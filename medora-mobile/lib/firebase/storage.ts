import { File } from "expo-file-system";
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { storage } from "./config";

/**
 * Reads a picked file's bytes into a form Firebase's uploadBytes
 * accepts. expo-file-system's File API reads the local URI natively
 * (it understands file:// and Android content:// URIs), which is
 * strictly more reliable than `fetch(localUri).blob()` — fetch on
 * Android can fail for content:// URIs returned by some document
 * providers (Drive, cloud pickers). Falls back to fetch for any URI
 * the File API rejects.
 */
async function readFileBytes(localUri: string): Promise<Blob | Uint8Array> {
  try {
    return await new File(localUri).bytes();
  } catch {
    const response = await fetch(localUri);
    return response.blob();
  }
}

/**
 * Uploads a prescription image and returns its download URL.
 * Accepts a local file URI (from expo-camera / expo-image-picker).
 */
export async function uploadPrescriptionImage(
  uid: string,
  localUri: string
): Promise<string> {
  const bytes = await readFileBytes(localUri);

  const filename = `${Date.now()}.jpg`;
  const storageRef = ref(storage, `users/${uid}/prescriptions/${filename}`);

  await uploadBytes(storageRef, bytes);
  return getDownloadURL(storageRef);
}

/**
 * Uploads an appointment attachment (PDF or image — reports, blood
 * tests, prior prescriptions) and returns its download URL. Same
 * upload mechanism as uploadPrescriptionImage above, generalized to
 * accept any file/extension rather than assuming a JPEG.
 */
export async function uploadAppointmentAttachment(
  uid: string,
  appointmentId: string,
  localUri: string,
  fileName: string
): Promise<string> {
  const bytes = await readFileBytes(localUri);

  const storageRef = ref(
    storage,
    `users/${uid}/appointments/${appointmentId}/${Date.now()}-${fileName}`
  );

  await uploadBytes(storageRef, bytes);
  return getDownloadURL(storageRef);
}
