import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { storage } from "./config";

/**
 * Uploads a prescription image and returns its download URL.
 * Accepts a local file URI (from expo-camera / expo-image-picker).
 */
export async function uploadPrescriptionImage(
  uid: string,
  localUri: string
): Promise<string> {
  const response = await fetch(localUri);
  const blob = await response.blob();

  const filename = `${Date.now()}.jpg`;
  const storageRef = ref(storage, `users/${uid}/prescriptions/${filename}`);

  await uploadBytes(storageRef, blob);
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
  const response = await fetch(localUri);
  const blob = await response.blob();

  const storageRef = ref(
    storage,
    `users/${uid}/appointments/${appointmentId}/${Date.now()}-${fileName}`
  );

  await uploadBytes(storageRef, blob);
  return getDownloadURL(storageRef);
}
