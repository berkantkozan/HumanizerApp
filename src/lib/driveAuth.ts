import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const DRIVE_SCOPES = ['https://www.googleapis.com/auth/drive.file'];

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of DRIVE_SCOPES) {
  provider.addScope(scope);
}

let isSigningIn = false;
let cachedAccessToken: string | null = null;

export const initDriveAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) => {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.();
      }
    } else {
      cachedAccessToken = null;
      onAuthFailure?.();
    }
  });
};

export const signInWithGoogleDrive = async (): Promise<{
  user: User;
  accessToken: string;
} | null> => {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Failed to obtain Google Drive access token.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
};

export const getDriveAccessToken = (): string | null => cachedAccessToken;

export const clearDriveToken = () => {
  cachedAccessToken = null;
};

export const signOutGoogleDrive = async () => {
  await auth.signOut();
  cachedAccessToken = null;
};

export async function uploadFileToGoogleDrive(params: {
  accessToken: string;
  fileName: string;
  mimeType: string;
  base64Content: string;
}): Promise<{ id: string; name: string; webViewLink?: string }> {
  const { accessToken, fileName, mimeType, base64Content } = params;

  const byteCharacters = atob(base64Content);
  const byteNumbers = new Array(byteCharacters.length);
  for (let i = 0; i < byteCharacters.length; i++) {
    byteNumbers[i] = byteCharacters.charCodeAt(i);
  }
  const fileBlob = new Blob([new Uint8Array(byteNumbers)], { type: mimeType });

  const metadata = {
    name: fileName,
    mimeType,
  };

  const form = new FormData();
  form.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json' })
  );
  form.append('file', fileBlob);

  const response = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      body: form,
    }
  );

  if (response.status === 401) {
    cachedAccessToken = null;
    throw new Error('UNAUTHORIZED_DRIVE_TOKEN');
  }

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Google Drive upload failed (${response.status}): ${text}`);
  }

  return (await response.json()) as { id: string; name: string; webViewLink?: string };
}

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
}

export async function listDriveDocuments(accessToken: string): Promise<DriveFileItem[]> {
  const query = encodeURIComponent(
    "trashed = false and (mimeType = 'application/pdf' or mimeType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' or mimeType = 'text/plain' or mimeType = 'application/vnd.google-apps.document')"
  );
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${query}&pageSize=12&orderBy=modifiedTime desc&fields=files(id,name,mimeType,modifiedTime)`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (res.status === 401) {
    cachedAccessToken = null;
    throw new Error('UNAUTHORIZED_DRIVE_TOKEN');
  }
  if (!res.ok) {
    throw new Error('Could not fetch files from Google Drive.');
  }
  const data = (await res.json()) as { files?: DriveFileItem[] };
  return data.files ?? [];
}

export async function downloadDriveFileAsBlob(
  accessToken: string,
  file: DriveFileItem
): Promise<{ blob: Blob; fileName: string; mimeType: string }> {
  let url = `https://www.googleapis.com/drive/v3/files/${file.id}?alt=media`;
  let targetMime = file.mimeType;
  let targetName = file.name;

  if (file.mimeType === 'application/vnd.google-apps.document') {
    targetMime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    url = `https://www.googleapis.com/drive/v3/files/${file.id}/export?mimeType=${encodeURIComponent(targetMime)}`;
    if (!targetName.toLowerCase().endsWith('.docx')) {
      targetName = `${targetName}.docx`;
    }
  }

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (res.status === 401) {
    cachedAccessToken = null;
    throw new Error('UNAUTHORIZED_DRIVE_TOKEN');
  }
  if (!res.ok) {
    throw new Error('Failed to download document from Google Drive.');
  }

  return {
    blob: await res.blob(),
    fileName: targetName,
    mimeType: targetMime,
  };
}
