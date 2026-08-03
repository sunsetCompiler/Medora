import { Image } from 'expo-image';
import { cssInterop } from 'nativewind';

cssInterop(Image, { className: 'style' });

/**
 * expo-image's <Image>, with nativewind className support registered.
 * Use in place of react-native's <Image> for remote (Storage) URLs to
 * get disk/memory caching for free — same className API either way.
 */
export { Image as CachedImage };
