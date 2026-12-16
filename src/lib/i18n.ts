import type { AppLanguage } from '../shared/types';

export interface Translations {
  nav: {
    studio: string;
    documents: string;
    extension: string;
    opensource: string;
    exportBtn: string;
  };
  hero: {
    headline: string;
    subhead: string;
  };
  toolbar: {
    outputLang: string;
    auto: string;
    turkish: string;
    english: string;
    register: string;
    registers: {
      academic: string;
      editorial: string;
      technical: string;
      conversational: string;
    };
    depth: string;
    depths: {
      light: string;
      balanced: string;
      deep: string;
    };
    preserveCitations: string;
    presets: string;
    presetTrAcademic: string;
    presetTrLit: string;
    presetEnEssay: string;
    humanizeCta: string;
    humanizing: string;
  };
  editor: {
    docTitlePlaceholder: string;
    sourceLabel: string;
    outputLabel: string;
    uploadFile: string;
    clearText: string;
    pastePlaceholder: string;
    outputEmptyTitle: string;
    outputEmptyDesc: string;
    viewClean: string;
    viewDiff: string;
    viewAudit: string;
    copyOutput: string;
    copied: string;
    rerollParagraph: string;
    rerolling: string;
    dropHint: string;
    parsingFile: string;
    editDirectlyHint: string;
  };
  metrics: {
    aiSignal: string;
    burstiness: string;
    copulaDensity: string;
    lexicalRichness: string;
    patternHits: string;
    before: string;
    after: string;
    lowRiskLabel: string;
    moderateRiskLabel: string;
    highRiskLabel: string;
    editorialNotesTitle: string;
    detectedStructuresTitle: string;
    noStructuresLeft: string;
  };
  documentsView: {
    title: string;
    subtitle: string;
    uploadZoneTitle: string;
    uploadZoneDesc: string;
    browseFiles: string;
    recentSessionsTitle: string;
    emptySessions: string;
    openInStudio: string;
    deleteSession: string;
    driveImportTitle: string;
    driveImportDesc: string;
    connectDrive: string;
    refreshDrive: string;
    importFromDrive: string;
  };
  exportDrawer: {
    title: string;
    subtitle: string;
    fileNameLabel: string;
    localDownloads: string;
    downloadDocx: string;
    downloadPdf: string;
    downloadTxt: string;
    cloudStorage: string;
    driveSignedOutDesc: string;
    driveConnectedAs: string;
    signOut: string;
    formatForDrive: string;
    saveToDrive: string;
    confirmDriveTitle: string;
    confirmDriveDesc: string;
    confirmSave: string;
    cancel: string;
    driveSuccess: string;
    openInDrive: string;
  };
  extensionView: {
    title: string;
    subtitle: string;
    downloadBundle: string;
    stepsTitle: string;
    step1Title: string;
    step1Desc: string;
    step2Title: string;
    step2Desc: string;
    step3Title: string;
    step3Desc: string;
    step4Title: string;
    step4Desc: string;
    endpointNote: string;
    copyCode: string;
  };
  openSourceView: {
    title: string;
    subtitle: string;
    principlesTitle: string;
    turkishRulesTitle: string;
    licenseTitle: string;
    githubReadyTitle: string;
    githubReadyDesc: string;
  };
}

export const TRANSLATIONS: Record<AppLanguage, Translations> = {
  tr: {
    nav: {
      studio: 'Stüdyo',
      documents: 'Belgeler',
      extension: 'Tarayıcı Eklentisi',
      opensource: 'Açık Kaynak',
      exportBtn: 'Dışa Aktar',
    },
    hero: {
      headline: 'Yapay zekâ izlerinden arınmış, özgün Türkçe ve akademik anlatım',
      subhead:
        'Basmakalıp bağlaçları, tekdüze "-maktadır" zincirlerini ve çeviri kokan tümceleri ayıklar; metninizi gerçek bir insan yazarın doğal ritmiyle yeniden kurar.',
    },
    toolbar: {
      outputLang: 'Dil',
      auto: 'Otomatik',
      turkish: 'Türkçe',
      english: 'English',
      register: 'Üslup',
      registers: {
        academic: 'Akademik (Tez / Makale)',
        editorial: 'Editoryal / Deneme',
        technical: 'Teknik Rapor',
        conversational: 'Doğal & Akıcı',
      },
      depth: 'Derinlik',
      depths: {
        light: 'Hafif Düzeltme',
        balanced: 'Dengeli',
        deep: 'Derin Yapılandırma',
      },
      preserveCitations: 'Atıfları ve terimleri koru',
      presets: 'Örnek metinler',
      presetTrAcademic: 'Türkçe Akademik Özet',
      presetTrLit: 'Türkçe Literatür Taraması',
      presetEnEssay: 'İngilizce Araştırma Paragrafı',
      humanizeCta: 'İnsanlaştır',
      humanizing: 'Yeniden kuruluyor...',
    },
    editor: {
      docTitlePlaceholder: 'Belge başlığı (isteğe bağlı)...',
      sourceLabel: 'Kaynak Metin',
      outputLabel: 'İnsanlaştırılmış Metin',
      uploadFile: 'PDF / Word Yükle',
      clearText: 'Temizle',
      pastePlaceholder:
        'Yapay zekâ ile oluşturduğunuz metni buraya yapıştırın veya yukarıdan .pdf / .docx belgesi yükleyin...',
      outputEmptyTitle: 'Özgün metniniz burada oluşacak',
      outputEmptyDesc:
        'Sol alana metin girin ya da bir PDF/Word belgesi yükleyin, ardından İnsanlaştır düğmesine basın.',
      viewClean: 'Temiz Metin',
      viewDiff: 'Karşılaştırma',
      viewAudit: 'Kalıp Analizi',
      copyOutput: 'Kopyala',
      copied: 'Kopyalandı',
      rerollParagraph: 'Paragrafı Yeniden Yaz',
      rerolling: 'Yenileniyor...',
      dropHint: 'PDF, DOCX, TXT veya MD dosyasını buraya bırakın',
      parsingFile: 'Belge okunuyor...',
      editDirectlyHint: 'Çıktı üzerinde doğrudan düzenleme yapabilirsiniz.',
    },
    metrics: {
      aiSignal: 'Tahmini YZ Sinyali',
      burstiness: 'Cümle Ritim Sapması (σ)',
      copulaDensity: '"-maktadır / -dır" Oranı',
      lexicalRichness: 'Sözcük Çeşitliliği',
      patternHits: 'Tespit Edilen Kalıp',
      before: 'Önce',
      after: 'Sonra',
      lowRiskLabel: 'Doğal İnsan Ritmi (<%10 Hedefi)',
      moderateRiskLabel: 'Orta Düzey Kalıp İzi',
      highRiskLabel: 'Yüksek YZ İmzası',
      editorialNotesTitle: 'Yapılan Başlıca Üslup Değişiklikleri',
      detectedStructuresTitle: 'Tespit Edilen Yapay Zekâ Kalıpları',
      noStructuresLeft: 'Çıktı metninde basmakalıp yapay zekâ kalıbı tespit edilmedi.',
    },
    documentsView: {
      title: 'Belge Çalışma Alanı ve Geçmiş',
      subtitle:
        'PDF ve Word (.docx) dosyalarını doğrudan içe aktarın, son çalışmalarınıza dönün veya Google Drive belgelerinizi açın.',
      uploadZoneTitle: 'PDF, Word (.docx) veya Metin Belgesi Yükle',
      uploadZoneDesc: 'En fazla 15 MB boyutunda Türkçe veya İngilizce belgeler desteklenir.',
      browseFiles: 'Bilgisayardan Seç',
      recentSessionsTitle: 'Son Yerel Çalışmalar',
      emptySessions: 'Henüz kaydedilmiş bir oturum yok. Stüdyoda bir metin insanlaştırdığınızda burada listelenir.',
      openInStudio: 'Stüdyoda Aç',
      deleteSession: 'Sil',
      driveImportTitle: 'Google Drive Belgeleri',
      driveImportDesc: 'Google Drive hesabınızdaki belgeleri stüdyoya aktararak doğrudan düzenleyin.',
      connectDrive: 'Google Drive Bağla',
      refreshDrive: 'Listeyi Yenile',
      importFromDrive: 'İçe Aktar',
    },
    exportDrawer: {
      title: 'Dışa Aktar ve Buluta Kaydet',
      subtitle: 'İnsanlaştırılmış metni cihazınıza indirin veya doğrudan Google Drive hesabınıza kaydedin.',
      fileNameLabel: 'Dosya Adı',
      localDownloads: 'Yerel İndirme',
      downloadDocx: 'Word (.docx) İndir',
      downloadPdf: 'PDF (.pdf) İndir',
      downloadTxt: 'Düz Metin (.txt) İndir',
      cloudStorage: 'Google Drive Bulut Kaydı',
      driveSignedOutDesc:
        'Oluşturduğunuz Word, PDF ve metin dosyalarını tek tıkla Drive hesabınıza kaydetmek için Google ile oturum açın.',
      driveConnectedAs: 'Bağlı hesap:',
      signOut: 'Çıkış Yap',
      formatForDrive: 'Drive dosya biçimi',
      saveToDrive: 'Google Drive’a Kaydet',
      confirmDriveTitle: 'Google Drive’a Kaydetmeyi Onayla',
      confirmDriveDesc: 'dosyası Google Drive hesabınıza yeni bir dosya olarak yüklenecek. Devam edilsin mi?',
      confirmSave: 'Evet, Drive’a Yükle',
      cancel: 'Vazgeç',
      driveSuccess: 'Dosya Google Drive’a başarıyla kaydedildi.',
      openInDrive: 'Drive’da Görüntüle',
    },
    extensionView: {
      title: 'Chrome ve Edge Tarayıcı Eklentisi',
      subtitle:
        'Herhangi bir web sayfasında (Google Docs, Overleaf, e-posta veya LMS) seçtiğiniz metni sağ tık veya açılır pencereyle anında insanlaştırın.',
      downloadBundle: 'Eklenti Paketini İndir (.zip)',
      stepsTitle: 'Kurulum Adımları (Manifest V3)',
      step1Title: 'Paketi indirin ve klasöre çıkarın',
      step1Desc: 'Yukarıdaki düğmeyle kalem-extension.zip dosyasını indirin ve bilgisayarınızda bir klasöre açın.',
      step2Title: 'Tarayıcı Uzantılar sayfasını açın',
      step2Desc: 'Chrome veya Edge adres çubuğuna chrome://extensions yazın ve sağ üstten Geliştirici Modu’nu açın.',
      step3Title: 'Paketlenmemiş öğe yükleyin',
      step3Desc: '"Paketlenmemiş öğe yükle" (Load unpacked) düğmesine tıklayıp çıkardığınız klasörü seçin.',
      step4Title: 'Metin seçip çalıştırın',
      step4Desc: 'Herhangi bir sayfada metin seçip sağ tıklayın ("Kalem ile İnsanlaştır") veya araç çubuğundan açın.',
      endpointNote: 'Eklenti otomatik olarak bu sunucunun /api/humanize uç noktasına bağlanacak biçimde yapılandırılmıştır.',
      copyCode: 'Kodu Kopyala',
    },
    openSourceView: {
      title: 'Açık Kaynak Mimarisi ve MIT Lisansı',
      subtitle:
        'Kalem Studio herkesin erişimine açık, şeffaf ve topluluk katkısına hazır bir açık kaynak projedir.',
      principlesTitle: 'Neden Yüzde 10 Altı Yapay Zekâ İzi Hedefleniyor?',
      turkishRulesTitle: 'Türkçe Modellerde Temizlenen Yapısal Kalıplar',
      licenseTitle: 'MIT Lisansı',
      githubReadyTitle: 'GitHub Deposu İçin Hazır Yapı',
      githubReadyDesc:
        'Kaynak kodun tamamı, LICENSE dosyası ve tarayıcı eklentisi boilerplate klasörü doğrudan GitHub deponuza gönderilmeye hazırdır.',
    },
  },
  en: {
    nav: {
      studio: 'Studio',
      documents: 'Documents',
      extension: 'Browser Extension',
      opensource: 'Open Source',
      exportBtn: 'Export',
    },
    hero: {
      headline: 'Authentic human prose, free from synthetic AI signatures',
      subhead:
        'Eliminates formulaic discourse connectors, repetitive Turkish "-maktadır" endings, and flat sentence cadence—rebuilding drafts with genuine scholarly voice.',
    },
    toolbar: {
      outputLang: 'Language',
      auto: 'Auto',
      turkish: 'Turkish',
      english: 'English',
      register: 'Register',
      registers: {
        academic: 'Academic Paper / Thesis',
        editorial: 'Editorial / Essay',
        technical: 'Technical Report',
        conversational: 'Natural & Fluid',
      },
      depth: 'Depth',
      depths: {
        light: 'Light Polish',
        balanced: 'Balanced',
        deep: 'Deep Reconstruction',
      },
      preserveCitations: 'Preserve citations & terms',
      presets: 'Sample presets',
      presetTrAcademic: 'Turkish Academic Abstract',
      presetTrLit: 'Turkish Literature Review',
      presetEnEssay: 'English Research Excerpt',
      humanizeCta: 'Humanize',
      humanizing: 'Reconstructing...',
    },
    editor: {
      docTitlePlaceholder: 'Document title (optional)...',
      sourceLabel: 'Source Draft',
      outputLabel: 'Humanized Manuscript',
      uploadFile: 'Upload PDF / Word',
      clearText: 'Clear',
      pastePlaceholder:
        'Paste AI-generated text here or upload a .pdf / .docx manuscript above...',
      outputEmptyTitle: 'Your humanized text will appear here',
      outputEmptyDesc:
        'Enter text or drop a PDF/Word file on the left, then select Humanize to run stylometric reconstruction.',
      viewClean: 'Clean Text',
      viewDiff: 'Inline Diff',
      viewAudit: 'Pattern Audit',
      copyOutput: 'Copy',
      copied: 'Copied',
      rerollParagraph: 'Rewrite Paragraph',
      rerolling: 'Rewriting...',
      dropHint: 'Drop a PDF, DOCX, TXT, or MD document here',
      parsingFile: 'Extracting document text...',
      editDirectlyHint: 'You can edit the output text directly before exporting.',
    },
    metrics: {
      aiSignal: 'Estimated AI Signal',
      burstiness: 'Burstiness (σ)',
      copulaDensity: '"-maktadır / -dır" Ratio',
      lexicalRichness: 'Lexical Diversity',
      patternHits: 'AI Patterns Flagged',
      before: 'Before',
      after: 'After',
      lowRiskLabel: 'Natural Human Cadence (<10% Target)',
      moderateRiskLabel: 'Moderate Synthetic Traces',
      highRiskLabel: 'High AI Pattern Density',
      editorialNotesTitle: 'Key Editorial Transformations',
      detectedStructuresTitle: 'Detected AI Writing Structures',
      noStructuresLeft: 'No formulaic AI structures remain in the rewritten output.',
    },
    documentsView: {
      title: 'Document Workspace & History',
      subtitle:
        'Import PDF and Word (.docx) manuscripts, resume recent local drafts, or pull files directly from Google Drive.',
      uploadZoneTitle: 'Upload PDF, Word (.docx), or Text Document',
      uploadZoneDesc: 'Supports Turkish and English manuscripts up to 15 MB.',
      browseFiles: 'Choose File',
      recentSessionsTitle: 'Recent Local Sessions',
      emptySessions: 'No saved sessions yet. Humanize a draft in the Studio to see your history here.',
      openInStudio: 'Open in Studio',
      deleteSession: 'Delete',
      driveImportTitle: 'Google Drive Documents',
      driveImportDesc: 'Browse documents created or shared with this app and load them into the Studio.',
      connectDrive: 'Connect Google Drive',
      refreshDrive: 'Refresh List',
      importFromDrive: 'Import',
    },
    exportDrawer: {
      title: 'Export & Cloud Storage',
      subtitle: 'Download your humanized manuscript locally or save it directly to Google Drive.',
      fileNameLabel: 'File Name',
      localDownloads: 'Local Download',
      downloadDocx: 'Download Word (.docx)',
      downloadPdf: 'Download PDF (.pdf)',
      downloadTxt: 'Download Plain Text (.txt)',
      cloudStorage: 'Google Drive Cloud Export',
      driveSignedOutDesc:
        'Sign in with Google to save your exported Word, PDF, or text files straight to your Google Drive.',
      driveConnectedAs: 'Connected as',
      signOut: 'Sign Out',
      formatForDrive: 'Drive file format',
      saveToDrive: 'Save to Google Drive',
      confirmDriveTitle: 'Confirm Google Drive Upload',
      confirmDriveDesc: 'will be uploaded as a new file to your Google Drive. Continue?',
      confirmSave: 'Upload to Drive',
      cancel: 'Cancel',
      driveSuccess: 'Saved to Google Drive successfully.',
      openInDrive: 'Open in Drive',
    },
    extensionView: {
      title: 'Chrome & Edge Browser Extension',
      subtitle:
        'Humanize selected text directly inside Google Docs, Overleaf, email clients, or any web page via right-click or popup.',
      downloadBundle: 'Download Extension Bundle (.zip)',
      stepsTitle: 'Installation Guide (Manifest V3)',
      step1Title: 'Download and extract the bundle',
      step1Desc: 'Click the button above to download kalem-extension.zip and extract it into a folder.',
      step2Title: 'Open browser extensions',
      step2Desc: 'Navigate to chrome://extensions in Chrome or Edge and enable Developer Mode.',
      step3Title: 'Load unpacked extension',
      step3Desc: 'Click "Load unpacked" and choose the extracted extension directory.',
      step4Title: 'Highlight and humanize anywhere',
      step4Desc: 'Select text on any webpage and right-click ("Humanize with Kalem") or open the toolbar popup.',
      endpointNote: 'The extension bundle is pre-configured to point to this server’s /api/humanize endpoint.',
      copyCode: 'Copy Code',
    },
    openSourceView: {
      title: 'Open-Source Architecture & MIT License',
      subtitle:
        'Kalem Studio is freely accessible to everyone and licensed under the permissive MIT License for GitHub hosting.',
      principlesTitle: 'How the <10% AI Detection Principle Works',
      turkishRulesTitle: 'Turkish AI Patterns Targeted & Replaced',
      licenseTitle: 'MIT License',
      githubReadyTitle: 'Ready for Your GitHub Repository',
      githubReadyDesc:
        'Complete source code, MIT LICENSE, and the Manifest V3 browser extension folder are structured for immediate GitHub publishing.',
    },
  },
};
