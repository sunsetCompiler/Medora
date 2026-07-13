import { apiClient, toApiError } from "./client";

/**
 * Sends a base64-encoded image to medora-backend for OCR.
 * Never runs OCR on-device — see /api/ocr/extract in medora-backend.
 */
export async function extractTextFromImage(imageBase64: string): Promise<string> {
  try {
    const { data } = await apiClient.post<{ text: string }>("/api/ocr/extract", {
      imageBase64,
    });
    return data.text;
  } catch (error) {
    throw toApiError(error);
  }
}
