import { uploadPhoto } from '@senzo/api-client';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

const MAX_WIDTH = 1600;

/** Pick from the library, shrink to a ≤ 1600 px JPEG (well under the 2 MB limit), upload. */
export async function pickAndUploadDishPhoto() {
  const picked = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 1,
  });
  const asset = picked.canceled ? null : picked.assets[0];
  if (!asset) return null;

  const context = ImageManipulator.manipulate(asset.uri);
  if (asset.width > MAX_WIDTH) context.resize({ width: MAX_WIDTH });
  const image = await (
    await context.renderAsync()
  ).saveAsync({
    compress: 0.8,
    format: SaveFormat.JPEG,
  });
  const blob = await (await fetch(image.uri)).blob();
  const { key } = await uploadPhoto('dish', blob, 'image/jpeg');
  return { key, previewUri: image.uri };
}
