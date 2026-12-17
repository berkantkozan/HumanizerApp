"""
Kalem Studio — Free Neural Model Microservice for Hugging Face Spaces (CPU Basic, 16 GB RAM).

Integrates pretrained, ungated, permissive-license (MIT / Apache-2.0) models directly:
  Detectors:
    - sloptotal/multilingual-fast-ai-detector (MIT, INT8 ONNX, EN+TR, 2048-token context)
    - desklib/ai-text-detector-v1.01 (MIT, DeBERTa-v3-large, EN specialist)
    - ads2009/turkish-ai-text-detector-convbert-last (Apache-2.0, ConvBERTurk, TR specialist)
  Optional lazy-loaded open-weight humanizers:
    - ekremcet/humanizer-tr (Apache-2.0, Qwen3-1.7B, Q4F16 ONNX, TR)
    - mradermacher/authormist-originality-GGUF (MIT, Qwen2.5-3B RL, Q4_K_M GGUF, EN)

Port 7860 binds immediately and detectors warm up in a background thread so HF Spaces
never hits a startup healthcheck timeout while downloading weights.
"""

from __future__ import annotations

import hmac
import json
import logging
import math
import os
import re
import threading
import time
import unicodedata
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Literal, Optional

os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")

import numpy as np
import onnxruntime as ort
import torch
import torch.nn as nn
from fastapi import Depends, FastAPI, Header, HTTPException
from huggingface_hub import hf_hub_download
from pydantic import BaseModel, Field
from safetensors.torch import load_file as load_safetensors
from tokenizers import Tokenizer
from transformers import AutoConfig, AutoModel, AutoModelForSequenceClassification, AutoTokenizer

logging.basicConfig(level=logging.INFO, format="[kalem-models] %(levelname)s %(message)s")
logger = logging.getLogger("kalem-models")

CPU_THREADS = max(1, min(4, int(os.environ.get("CPU_THREADS", str(os.cpu_count() or 2)))))
torch.set_num_threads(CPU_THREADS)

ENABLE_DESKLIB = os.environ.get("ENABLE_DESKLIB", "1") != "0"
ENABLE_TR_CONVBERT = os.environ.get("ENABLE_TR_CONVBERT", "1") != "0"
ENABLE_EN_HUMANIZER = os.environ.get("ENABLE_EN_HUMANIZER", "1") != "0"
ENABLE_TR_HUMANIZER = os.environ.get("ENABLE_TR_HUMANIZER", "1") != "0"

SLOPTOTAL_REPO = os.environ.get("SLOPTOTAL_REPO", "sloptotal/multilingual-fast-ai-detector")
DESKLIB_REPO = os.environ.get("DESKLIB_REPO", "desklib/ai-text-detector-v1.01")
TR_CONVBERT_REPO = os.environ.get("TR_CONVBERT_REPO", "ads2009/turkish-ai-text-detector-convbert-last")
EN_HUMANIZER_REPO = os.environ.get("EN_HUMANIZER_REPO", "mradermacher/authormist-originality-GGUF")
EN_HUMANIZER_FILE = os.environ.get("EN_HUMANIZER_FILE", "authormist-originality.Q4_K_M.gguf")
TR_HUMANIZER_REPO = os.environ.get("TR_HUMANIZER_REPO", "ekremcet/humanizer-tr")

SPACE_API_KEY = os.environ.get("SPACE_API_KEY", "").strip()

EKREM_TR_SYSTEM_PROMPT = (
    "Sen Türkçe metinleri doğallaştıran deneyimli bir editörsün. Verilen metindeki tüm olguları, "
    "sayıları, tarihleri, özel adları ve olumsuzlukları %100 eksiksiz koruyarak; yapay zekâ "
    "kalıplarını, markdown başlık/kalın vurgu/madde listesi/uzun tire biçimlendirmesini ve klişe "
    "geçişleri kaldırıp metni gerçek bir insanın yazdığı doğal, düzgün ve akıcı Türkçeyle yeniden "
    "yaz. Yeni bilgi ekleme, anlamı değiştirme, açıklama yapma; yalnızca yeniden yazılmış metni döndür."
)

AUTHMIST_EN_BASE_PROMPT = (
    "Please paraphrase the following text to make it more human-like while preserving the original "
    "meaning, every fact, number, date, quote, citation, and proper noun. Keep the paraphrase close "
    "to the original length and do not add new details or commentary. Return only the rewritten text."
)

REGISTER_HINTS_EN = {
    "academic": " Keep a clear, plain-spoken scholarly tone without stiff filler.",
    "editorial": " Keep a crisp, natural magazine-essay tone.",
    "technical": " Keep a direct, accurate engineering tone.",
    "conversational": " Keep a relaxed, everyday spoken-like tone.",
}


def verify_api_key(authorization: Optional[str] = Header(default=None)) -> None:
    if not SPACE_API_KEY:
        return
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing Bearer token.")
    token = authorization[7:].strip()
    if not hmac.compare_digest(token, SPACE_API_KEY):
        raise HTTPException(status_code=403, detail="Invalid API token.")


def normalize_for_detection(text: str) -> str:
    # NFKC + strip invisible zero-width characters (recommended by SlopTotal)
    cleaned = unicodedata.normalize("NFKC", text)
    cleaned = re.sub(r"[\u200b\u200c\u200d\ufeff]", "", cleaned)
    cleaned = cleaned.replace("\u00a0", " ").replace("\r\n", "\n")
    cleaned = re.sub(r"[ \t]+", " ", cleaned)
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    return cleaned.strip()


def split_paragraphs(text: str) -> list[str]:
    return [p.strip() for p in re.split(r"\n{2,}", text.strip()) if p.strip()]


def split_into_chunks(text: str, max_words: int = 210) -> list[list[str]]:
    """Returns paragraphs, each split into sentence-aligned chunks <= max_words."""
    out: list[list[str]] = []
    for para in split_paragraphs(text):
        words = para.split()
        if len(words) <= max_words:
            out.append([para])
            continue
        sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", para) if s.strip()]
        chunks: list[str] = []
        buf: list[str] = []
        buf_words = 0
        for sent in sentences:
            sw = len(sent.split())
            if buf and buf_words + sw > max_words:
                chunks.append(" ".join(buf))
                buf = [sent]
                buf_words = sw
            else:
                buf.append(sent)
                buf_words += sw
        if buf:
            chunks.append(" ".join(buf))
        out.append(chunks if chunks else [para])
    return out


def sigmoid(x: float) -> float:
    return 1.0 / (1.0 + math.exp(-max(-30.0, min(30.0, x))))


def make_ort_session(model_path: str) -> ort.InferenceSession:
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = CPU_THREADS
    opts.inter_op_num_threads = 1
    opts.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
    return ort.InferenceSession(model_path, sess_options=opts, providers=["CPUExecutionProvider"])


class SlopTotalDetector:
    """Fast calibrated multilingual ONNX detector (mmBERT-base INT8, 2,048-token context)."""

    def __init__(self, repo_id: str) -> None:
        self.repo_id = repo_id
        self.model_path = hf_hub_download(repo_id=repo_id, filename="onnx/model_int8.onnx")
        self.tok_path = hf_hub_download(repo_id=repo_id, filename="tokenizer.json")
        self.cal_path = hf_hub_download(repo_id=repo_id, filename="calibration.json")
        cal = json.loads(Path(self.cal_path).read_text(encoding="utf-8"))
        self.max_tokens = int(cal.get("max_tokens", 2048))
        knots = cal.get("band_knots") or [[-4.3, 0.0], [0.7, 30.0], [1.2, 55.0], [5.6, 100.0]]
        self.knot_x = [float(k[0]) for k in knots]
        self.knot_y = [float(k[1]) for k in knots]
        self.tokenizer = Tokenizer.from_file(self.tok_path)
        self.tokenizer.no_truncation()
        self.sess = make_ort_session(self.model_path)
        self.input_names = {i.name for i in self.sess.get_inputs()}

    def _run_ids(self, ids: list[int]) -> float:
        arr = np.asarray([ids], dtype=np.int64)
        mask = np.ones_like(arr, dtype=np.int64)
        feed: dict[str, np.ndarray] = {"input_ids": arr, "attention_mask": mask}
        if "token_type_ids" in self.input_names:
            feed["token_type_ids"] = np.zeros_like(arr, dtype=np.int64)
        out = self.sess.run(None, feed)[0]
        return float(np.ravel(out)[0])

    def predict(self, text: str) -> dict[str, float]:
        t0 = time.perf_counter()
        enc = self.tokenizer.encode(text)
        ids = enc.ids
        if not ids:
            return {"aiPct": 0.0, "logit": -4.0, "latencyMs": 0.0}

        if len(ids) <= self.max_tokens:
            mean_logit = self._run_ids(ids)
        else:
            # Sliding windows capped at 4 passes for responsive CPU latency
            win = max(512, self.max_tokens - 2)
            stride = int(win * 0.75)
            cls_id = ids[0]
            sep_id = ids[-1]
            body = ids[1:-1] if len(ids) > 2 else ids
            logits: list[float] = []
            weights: list[int] = []
            for start in range(0, len(body), stride):
                chunk = body[start : start + win]
                if len(chunk) < 24 and logits:
                    break
                logits.append(self._run_ids([cls_id] + chunk + [sep_id]))
                weights.append(len(chunk))
                if len(logits) >= 4:
                    break
            mean_logit = float(np.average(logits, weights=weights))

        score = float(np.clip(np.interp(mean_logit, self.knot_x, self.knot_y), 0.0, 100.0))
        return {
            "aiPct": round(score, 1),
            "logit": round(mean_logit, 4),
            "latencyMs": round((time.perf_counter() - t0) * 1000.0, 1),
        }


class _DesklibModule(nn.Module):
    """Exact mean-pooling architecture of desklib/ai-text-detector-v1.01 (transformers 4/5 safe)."""

    def __init__(self, config: Any) -> None:
        super().__init__()
        self.model = AutoModel.from_config(config)
        self.classifier = nn.Linear(config.hidden_size, 1)

    def forward(self, input_ids: torch.Tensor, attention_mask: torch.Tensor) -> torch.Tensor:
        outputs = self.model(input_ids=input_ids, attention_mask=attention_mask)
        hidden = outputs[0]
        mask_exp = attention_mask.unsqueeze(-1).expand(hidden.size()).float()
        pooled = (hidden * mask_exp).sum(dim=1) / torch.clamp(mask_exp.sum(dim=1), min=1e-9)
        return self.classifier(pooled).squeeze(-1)


class DesklibDetector:
    """English DeBERTa-v3-large AI detector with sliding-window chunking."""

    def __init__(self, repo_id: str) -> None:
        self.repo_id = repo_id
        self.tokenizer = AutoTokenizer.from_pretrained(repo_id)
        config = AutoConfig.from_pretrained(repo_id)
        weights_path = hf_hub_download(repo_id=repo_id, filename="model.safetensors")
        self.net = _DesklibModule(config)
        state = load_safetensors(weights_path, device="cpu")
        missing, unexpected = self.net.load_state_dict(state, strict=False)
        if any(k.startswith("classifier.") for k in missing) or len(missing) > 4:
            raise RuntimeError(f"Desklib checkpoint mismatch; missing keys: {missing[:6]}")
        if missing or unexpected:
            logger.info("Desklib load notes: missing=%s unexpected=%s", missing[:4], unexpected[:4])
        self.net.eval()

    @torch.inference_mode()
    def predict(self, text: str) -> dict[str, float]:
        t0 = time.perf_counter()
        raw_ids = self.tokenizer.encode(text, add_special_tokens=False)
        if not raw_ids:
            return {"aiPct": 0.0, "latencyMs": 0.0}

        cls_id = self.tokenizer.cls_token_id
        sep_id = self.tokenizer.sep_token_id
        win = 510
        stride = 384
        probs: list[float] = []
        weights: list[int] = []
        for start in range(0, len(raw_ids), stride):
            chunk = raw_ids[start : start + win]
            if len(chunk) < 20 and probs:
                break
            seq = ([cls_id] if cls_id is not None else []) + chunk + ([sep_id] if sep_id is not None else [])
            inp = torch.tensor([seq], dtype=torch.long)
            mask = torch.ones_like(inp, dtype=torch.long)
            logit = float(self.net(inp, mask).item())
            probs.append(sigmoid(logit))
            weights.append(len(chunk))
            if len(probs) >= 4:
                break

        score = float(np.average(probs, weights=weights)) * 100.0
        return {
            "aiPct": round(score, 1),
            "latencyMs": round((time.perf_counter() - t0) * 1000.0, 1),
        }


class ConvBertTurkishDetector:
    """Native Turkish ConvBERTurk detector (ads2009/turkish-ai-text-detector-convbert-last)."""

    def __init__(self, repo_id: str) -> None:
        self.repo_id = repo_id
        self.tokenizer = AutoTokenizer.from_pretrained(repo_id)
        self.model = AutoModelForSequenceClassification.from_pretrained(repo_id)
        self.model.eval()
        id2label = getattr(self.model.config, "id2label", {}) or {}
        self.ai_idx = 1
        for k, v in id2label.items():
            if str(v).upper() == "AI":
                self.ai_idx = int(k)
                break
        self.human_idx = 0 if self.ai_idx == 1 else 1
        # Matches sentinel_meta.json (max_len: 128)
        self.max_body = 126
        self.stride = 96
        # Mild temperature smoothing so overconfident out-of-domain logits blend smoothly with SlopTotal
        self.temperature = 2.2

    @torch.inference_mode()
    def predict(self, text: str) -> dict[str, float]:
        t0 = time.perf_counter()
        raw_ids = self.tokenizer.encode(text, add_special_tokens=False)
        if not raw_ids:
            return {"aiPct": 0.0, "latencyMs": 0.0}

        cls_id = self.tokenizer.cls_token_id
        sep_id = self.tokenizer.sep_token_id
        diffs: list[float] = []
        weights: list[int] = []
        for start in range(0, len(raw_ids), self.stride):
            chunk = raw_ids[start : start + self.max_body]
            if len(chunk) < 16 and diffs:
                break
            seq = ([cls_id] if cls_id is not None else []) + chunk + ([sep_id] if sep_id is not None else [])
            inp = torch.tensor([seq], dtype=torch.long)
            mask = torch.ones_like(inp, dtype=torch.long)
            logits = self.model(input_ids=inp, attention_mask=mask).logits[0]
            diff = float((logits[self.ai_idx] - logits[self.human_idx]).item())
            diffs.append(diff)
            weights.append(len(chunk))
            if len(diffs) >= 10:
                break

        mean_diff = float(np.average(diffs, weights=weights))
        score = sigmoid(mean_diff / self.temperature) * 100.0
        return {
            "aiPct": round(score, 1),
            "latencyMs": round((time.perf_counter() - t0) * 1000.0, 1),
        }


def _sample_next_token(
    logits: np.ndarray,
    generated: list[int],
    rng: np.random.Generator,
    temperature: float,
    top_p: float,
    repetition_penalty: float,
) -> int:
    scores = logits.astype(np.float64, copy=True)
    if repetition_penalty > 1.0 and generated:
        recent = set(generated[-128:])
        for tid in recent:
            if 0 <= tid < scores.shape[0]:
                if scores[tid] > 0:
                    scores[tid] /= repetition_penalty
                else:
                    scores[tid] *= repetition_penalty

    if temperature <= 0.05:
        return int(np.argmax(scores))

    scores /= temperature
    scores -= np.max(scores)
    probs = np.exp(scores)
    probs /= np.sum(probs)

    if 0.0 < top_p < 1.0:
        order = np.argsort(probs)[::-1]
        sorted_probs = probs[order]
        cum = np.cumsum(sorted_probs)
        cutoff = int(np.searchsorted(cum, top_p)) + 1
        keep = order[: max(1, min(cutoff, 80))]
        keep_probs = probs[keep]
        keep_probs /= np.sum(keep_probs)
        return int(rng.choice(keep, p=keep_probs))

    return int(rng.choice(len(probs), p=probs))


def _strip_model_artifacts(text: str) -> str:
    cleaned = re.sub(r"<think>.*?</think>", "", text, flags=re.DOTALL)
    cleaned = cleaned.replace("<|im_end|>", "").replace("<|endoftext|>", "").strip()
    cleaned = re.sub(r"^```(?:text|markdown|tr|en)?\s*", "", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\s*```$", "", cleaned).strip()
    return cleaned


class EkremTurkishHumanizer:
    """Lazy-loaded ONNX Qwen3-1.7B Turkish humanizer (ekremcet/humanizer-tr, Q4F16)."""

    def __init__(self, repo_id: str) -> None:
        self.repo_id = repo_id
        self.model_path = hf_hub_download(repo_id=repo_id, filename="onnx/model_q4f16.onnx")
        tok_path = hf_hub_download(repo_id=repo_id, filename="tokenizer.json")
        cfg_path = hf_hub_download(repo_id=repo_id, filename="config.json")
        cfg = json.loads(Path(cfg_path).read_text(encoding="utf-8"))
        self.num_kv_heads = int(cfg.get("num_key_value_heads", 8))
        self.head_dim = int(cfg.get("head_dim", 128))
        eos = cfg.get("eos_token_id", 151645)
        self.eos_ids = {int(x) for x in eos} if isinstance(eos, list) else {int(eos), 151643}
        self.tokenizer = Tokenizer.from_file(tok_path)
        self.sess = make_ort_session(self.model_path)
        self.inputs = self.sess.get_inputs()
        self.output_names = [o.name for o in self.sess.get_outputs()]
        self.has_position_ids = any(i.name == "position_ids" for i in self.inputs)
        self.past_inputs = [i for i in self.inputs if i.name.startswith("past_key_values.")]

    def _dtype_for(self, ort_type: str) -> Any:
        if "float16" in ort_type:
            return np.float16
        return np.float32

    def _generate_chunk(self, chunk: str, temperature: float, seed: Optional[int]) -> str:
        prompt = (
            f"<|im_start|>system\n{EKREM_TR_SYSTEM_PROMPT}<|im_end|>\n"
            f"<|im_start|>user\n{chunk}<|im_end|>\n"
            "<|im_start|>assistant\n<think>\n\n</think>\n\n"
        )
        prompt_ids = self.tokenizer.encode(prompt, add_special_tokens=False).ids
        chunk_tok_len = max(24, len(self.tokenizer.encode(chunk, add_special_tokens=False).ids))
        max_new = min(580, max(96, int(chunk_tok_len * 1.6)))
        rng = np.random.default_rng(seed if seed is not None else None)

        past_map: dict[str, np.ndarray] = {}
        for inp in self.past_inputs:
            past_map[inp.name] = np.zeros((1, self.num_kv_heads, 0, self.head_dim), dtype=self._dtype_for(inp.type))

        seq_len = len(prompt_ids)
        cur_ids = np.asarray([prompt_ids], dtype=np.int64)
        total_len = seq_len
        generated: list[int] = []

        for step in range(max_new):
            feed: dict[str, np.ndarray] = {
                "input_ids": cur_ids,
                "attention_mask": np.ones((1, total_len), dtype=np.int64),
            }
            if self.has_position_ids:
                if step == 0:
                    feed["position_ids"] = np.arange(0, seq_len, dtype=np.int64)[None, :]
                else:
                    feed["position_ids"] = np.asarray([[total_len - 1]], dtype=np.int64)
            feed.update(past_map)

            outputs = self.sess.run(self.output_names, feed)
            out_dict = dict(zip(self.output_names, outputs))
            logits = out_dict["logits"][0, -1, :]
            next_id = _sample_next_token(
                logits,
                generated,
                rng=rng,
                temperature=temperature,
                top_p=0.90,
                repetition_penalty=1.05,
            )
            if next_id in self.eos_ids:
                break
            generated.append(next_id)

            # Rotate present.*.key/value -> past_key_values.*.key/value
            for inp in self.past_inputs:
                present_name = inp.name.replace("past_key_values.", "present.", 1)
                if present_name in out_dict:
                    past_map[inp.name] = out_dict[present_name]

            cur_ids = np.asarray([[next_id]], dtype=np.int64)
            total_len += 1

        decoded = self.tokenizer.decode(generated, skip_special_tokens=True)
        return _strip_model_artifacts(decoded) or chunk

    def rewrite(self, text: str, depth: str, seed: Optional[int]) -> tuple[str, int]:
        temp = {"light": 0.25, "balanced": 0.35, "deep": 0.55}.get(depth, 0.35)
        para_chunks = split_into_chunks(text, max_words=200)
        rebuilt_paras: list[str] = []
        count = 0
        for chunks in para_chunks:
            parts: list[str] = []
            for ch in chunks:
                ch_seed = (seed + count * 31) if seed is not None else None
                parts.append(self._generate_chunk(ch, temperature=temp, seed=ch_seed))
                count += 1
            rebuilt_paras.append(" ".join(p.strip() for p in parts if p.strip()))
        return "\n\n".join(rebuilt_paras), count


class AuthorMistEnglishHumanizer:
    """Lazy-loaded GGUF Qwen2.5-3B RL English humanizer (authormist-originality)."""

    def __init__(self, repo_id: str, filename: str) -> None:
        from llama_cpp import Llama  # imported lazily so detectors still run if llama_cpp is unavailable

        self.repo_id = repo_id
        self.filename = filename
        model_path = hf_hub_download(repo_id=repo_id, filename=filename)
        self.llm = Llama(
            model_path=model_path,
            n_ctx=2048,
            n_threads=CPU_THREADS,
            n_batch=256,
            verbose=False,
        )

    def rewrite(self, text: str, register: str, depth: str, seed: Optional[int]) -> tuple[str, int]:
        temp = {"light": 0.35, "balanced": 0.60, "deep": 0.80}.get(depth, 0.60)
        reg_hint = REGISTER_HINTS_EN.get(register, "")
        para_chunks = split_into_chunks(text, max_words=210)
        rebuilt_paras: list[str] = []
        count = 0
        for chunks in para_chunks:
            parts: list[str] = []
            for ch in chunks:
                est_tokens = max(48, int(len(ch.split()) * 1.45))
                max_tokens = min(640, max(120, int(est_tokens * 1.55)))
                res = self.llm.create_chat_completion(
                    messages=[
                        {
                            "role": "system",
                            "content": "You are a careful editor who rewrites text into natural human prose while preserving all facts, numbers, quotes, and citations.",
                        },
                        {
                            "role": "user",
                            "content": f"{AUTHMIST_EN_BASE_PROMPT}{reg_hint}\n\n{ch}",
                        },
                    ],
                    temperature=temp,
                    top_p=0.90,
                    repeat_penalty=1.08,
                    max_tokens=max_tokens,
                    seed=(seed + count * 31) if seed is not None else -1,
                )
                content = ""
                choices = res.get("choices") or []
                if choices:
                    content = (choices[0].get("message") or {}).get("content") or ""
                cleaned = _strip_model_artifacts(content)
                parts.append(cleaned or ch)
                count += 1
            rebuilt_paras.append(" ".join(p.strip() for p in parts if p.strip()))
        return "\n\n".join(rebuilt_paras), count


class ModelRegistry:
    def __init__(self) -> None:
        self._load_locks = {
            "sloptotal": threading.Lock(),
            "desklib": threading.Lock(),
            "convbert_tr": threading.Lock(),
            "en_humanizer": threading.Lock(),
            "tr_humanizer": threading.Lock(),
        }
        self.infer_lock = threading.Lock()
        self.sloptotal: Optional[SlopTotalDetector] = None
        self.desklib: Optional[DesklibDetector] = None
        self.convbert_tr: Optional[ConvBertTurkishDetector] = None
        self.en_humanizer: Optional[AuthorMistEnglishHumanizer] = None
        self.tr_humanizer: Optional[EkremTurkishHumanizer] = None
        self.errors: dict[str, str] = {}
        self.warming_up = False

    def get_sloptotal(self) -> Optional[SlopTotalDetector]:
        if self.sloptotal is not None:
            return self.sloptotal
        with self._load_locks["sloptotal"]:
            if self.sloptotal is None and "sloptotal" not in self.errors:
                try:
                    logger.info("Loading %s ...", SLOPTOTAL_REPO)
                    self.sloptotal = SlopTotalDetector(SLOPTOTAL_REPO)
                    logger.info("Loaded %s", SLOPTOTAL_REPO)
                except Exception as exc:
                    self.errors["sloptotal"] = str(exc)
                    logger.exception("Failed to load SlopTotal: %s", exc)
        return self.sloptotal

    def get_desklib(self) -> Optional[DesklibDetector]:
        if not ENABLE_DESKLIB:
            return None
        if self.desklib is not None:
            return self.desklib
        with self._load_locks["desklib"]:
            if self.desklib is None and "desklib" not in self.errors:
                try:
                    logger.info("Loading %s ...", DESKLIB_REPO)
                    self.desklib = DesklibDetector(DESKLIB_REPO)
                    logger.info("Loaded %s", DESKLIB_REPO)
                except Exception as exc:
                    self.errors["desklib"] = str(exc)
                    logger.exception("Failed to load Desklib: %s", exc)
        return self.desklib

    def get_convbert_tr(self) -> Optional[ConvBertTurkishDetector]:
        if not ENABLE_TR_CONVBERT:
            return None
        if self.convbert_tr is not None:
            return self.convbert_tr
        with self._load_locks["convbert_tr"]:
            if self.convbert_tr is None and "convbert_tr" not in self.errors:
                try:
                    logger.info("Loading %s ...", TR_CONVBERT_REPO)
                    self.convbert_tr = ConvBertTurkishDetector(TR_CONVBERT_REPO)
                    logger.info("Loaded %s", TR_CONVBERT_REPO)
                except Exception as exc:
                    self.errors["convbert_tr"] = str(exc)
                    logger.exception("Failed to load Turkish ConvBERT: %s", exc)
        return self.convbert_tr

    def get_en_humanizer(self) -> Optional[AuthorMistEnglishHumanizer]:
        if not ENABLE_EN_HUMANIZER:
            return None
        if self.en_humanizer is not None:
            return self.en_humanizer
        with self._load_locks["en_humanizer"]:
            if self.en_humanizer is None and "en_humanizer" not in self.errors:
                try:
                    logger.info("Loading %s (%s) ...", EN_HUMANIZER_REPO, EN_HUMANIZER_FILE)
                    self.en_humanizer = AuthorMistEnglishHumanizer(EN_HUMANIZER_REPO, EN_HUMANIZER_FILE)
                    logger.info("Loaded %s", EN_HUMANIZER_REPO)
                except Exception as exc:
                    self.errors["en_humanizer"] = str(exc)
                    logger.exception("Failed to load EN humanizer: %s", exc)
        return self.en_humanizer

    def get_tr_humanizer(self) -> Optional[EkremTurkishHumanizer]:
        if not ENABLE_TR_HUMANIZER:
            return None
        if self.tr_humanizer is not None:
            return self.tr_humanizer
        with self._load_locks["tr_humanizer"]:
            if self.tr_humanizer is None and "tr_humanizer" not in self.errors:
                try:
                    logger.info("Loading %s ...", TR_HUMANIZER_REPO)
                    self.tr_humanizer = EkremTurkishHumanizer(TR_HUMANIZER_REPO)
                    logger.info("Loaded %s", TR_HUMANIZER_REPO)
                except Exception as exc:
                    self.errors["tr_humanizer"] = str(exc)
                    logger.exception("Failed to load TR humanizer: %s", exc)
        return self.tr_humanizer

    def warmup_detectors(self) -> None:
        self.warming_up = True
        try:
            self.get_sloptotal()
            if ENABLE_DESKLIB:
                self.get_desklib()
            if ENABLE_TR_CONVBERT:
                self.get_convbert_tr()
        finally:
            self.warming_up = False


registry = ModelRegistry()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    thread = threading.Thread(target=registry.warmup_detectors, daemon=True)
    thread.start()
    yield


app = FastAPI(title="Kalem Studio Models", version="1.0.0", lifespan=lifespan)


class DetectRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=45000)
    lang: Literal["en", "tr"] = "en"
    include_paragraphs: bool = True
    fast_only: bool = False


class HumanizeRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=12000)
    lang: Literal["en", "tr"] = "en"
    register: str = "academic"
    depth: Literal["light", "balanced", "deep"] = "balanced"
    seed: Optional[int] = None


def _verdict(score: float) -> Literal["clean", "mixed", "ai"]:
    if score < 30.0:
        return "clean"
    if score < 55.0:
        return "mixed"
    return "ai"


@app.get("/")
@app.get("/health")
def health() -> dict[str, Any]:
    detectors_loaded = []
    if registry.sloptotal is not None:
        detectors_loaded.append("sloptotal")
    if registry.desklib is not None:
        detectors_loaded.append("desklib")
    if registry.convbert_tr is not None:
        detectors_loaded.append("convbert-tr")

    humanizers_enabled = []
    if ENABLE_EN_HUMANIZER and "en_humanizer" not in registry.errors:
        humanizers_enabled.append("en:authormist-originality")
    if ENABLE_TR_HUMANIZER and "tr_humanizer" not in registry.errors:
        humanizers_enabled.append("tr:ekremcet/humanizer-tr")

    return {
        "status": "ok",
        "service": "kalem-studio-models",
        "warmingUp": registry.warming_up,
        "detectorsLoaded": detectors_loaded,
        "detectorsEnabled": [
            "sloptotal",
            *(["desklib"] if ENABLE_DESKLIB else []),
            *(["convbert-tr"] if ENABLE_TR_CONVBERT else []),
        ],
        "humanizersEnabled": humanizers_enabled,
        "humanizersLoaded": [
            *(["en"] if registry.en_humanizer is not None else []),
            *(["tr"] if registry.tr_humanizer is not None else []),
        ],
    }


@app.post("/detect", dependencies=[Depends(verify_api_key)])
def detect(req: DetectRequest) -> dict[str, Any]:
    t0 = time.perf_counter()
    cleaned = normalize_for_detection(req.text)
    if not cleaned:
        raise HTTPException(status_code=400, detail="Text is empty after normalization.")

    slop = registry.get_sloptotal()
    specialist = None
    if not req.fast_only:
        specialist = registry.get_desklib() if req.lang == "en" else registry.get_convbert_tr()

    if slop is None and specialist is None:
        raise HTTPException(status_code=503, detail="No neural detector models are currently loaded.")

    engines: list[dict[str, Any]] = []
    paragraphs_out: list[dict[str, Any]] = []

    with registry.infer_lock:
        if slop is not None:
            r = slop.predict(cleaned)
            engines.append(
                {
                    "id": SLOPTOTAL_REPO,
                    "label": "SlopTotal mmBERT",
                    "aiPct": r["aiPct"],
                    "weight": 0.60 if req.lang == "en" else 0.65,
                    "latencyMs": r["latencyMs"],
                }
            )
        if specialist is not None:
            r = specialist.predict(cleaned)
            if req.lang == "en":
                engines.append(
                    {
                        "id": DESKLIB_REPO,
                        "label": "Desklib DeBERTa-v3",
                        "aiPct": r["aiPct"],
                        "weight": 0.40,
                        "latencyMs": r["latencyMs"],
                    }
                )
            else:
                engines.append(
                    {
                        "id": TR_CONVBERT_REPO,
                        "label": "ConvBERTurk",
                        "aiPct": r["aiPct"],
                        "weight": 0.35,
                        "latencyMs": r["latencyMs"],
                    }
                )

        if req.include_paragraphs and slop is not None:
            paras = split_paragraphs(cleaned)
            if 2 <= len(paras) <= 14:
                for idx, para in enumerate(paras):
                    if len(para.split()) < 18:
                        continue
                    pr = slop.predict(para)
                    paragraphs_out.append(
                        {
                            "index": idx,
                            "aiPct": round(pr["aiPct"]),
                            "verdict": _verdict(pr["aiPct"]),
                        }
                    )

    total_w = sum(e["weight"] for e in engines) or 1.0
    ensemble_pct = round(sum(e["aiPct"] * (e["weight"] / total_w) for e in engines))
    ensemble_pct = max(0, min(100, int(ensemble_pct)))
    for e in engines:
        e["weight"] = round(e["weight"] / total_w, 2)

    return {
        "aiPct": ensemble_pct,
        "verdict": _verdict(float(ensemble_pct)),
        "engines": engines,
        "paragraphs": paragraphs_out,
        "totalLatencyMs": round((time.perf_counter() - t0) * 1000.0, 1),
    }


@app.post("/humanize", dependencies=[Depends(verify_api_key)])
def humanize(req: HumanizeRequest) -> dict[str, Any]:
    t0 = time.perf_counter()
    cleaned = req.text.replace("\r\n", "\n").strip()
    if not cleaned:
        raise HTTPException(status_code=400, detail="Text is empty.")

    if req.lang == "tr":
        model = registry.get_tr_humanizer()
        if model is None:
            raise HTTPException(
                status_code=503,
                detail="Turkish open-weight humanizer is unavailable on this Space.",
            )
        with registry.infer_lock:
            rewritten, chunks = model.rewrite(cleaned, depth=req.depth, seed=req.seed)
        model_id = TR_HUMANIZER_REPO
    else:
        model = registry.get_en_humanizer()
        if model is None:
            raise HTTPException(
                status_code=503,
                detail="English open-weight humanizer is unavailable on this Space.",
            )
        with registry.infer_lock:
            rewritten, chunks = model.rewrite(
                cleaned,
                register=req.register,
                depth=req.depth,
                seed=req.seed,
            )
        model_id = f"{EN_HUMANIZER_REPO} ({EN_HUMANIZER_FILE})"

    return {
        "text": rewritten,
        "model": model_id,
        "chunksProcessed": chunks,
        "latencyMs": round((time.perf_counter() - t0) * 1000.0, 1),
    }
