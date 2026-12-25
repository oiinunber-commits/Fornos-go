import { Alert, Platform } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';

const MAX = 10 * 1024 * 1024;

async function camera(front) {
  if (Platform.OS !== 'web' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) {
    throw new Error('Autorize a câmera nas permissões do app, ou escolha uma foto da galeria.');
  }
  return ImagePicker.launchCameraAsync({
    mediaTypes: ['images'],
    quality: 0.3,
    base64: true,
    cameraType: front ? ImagePicker.CameraType.front : ImagePicker.CameraType.back,
  });
}

async function gallery() {
  if (Platform.OS !== 'web') {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      throw new Error('Autorize a galeria nas permissões do app para escolher uma foto.');
    }
  }
  return ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: 0.3,
    base64: true,
  });
}

/** Tirar foto na hora, escolher da galeria ou, em `doc`, um arquivo. Devolve null se a pessoa desistir. */
export const getPhoto = ({ title, text, doc }) => new Promise((resolve, reject) => {
  let picked = false;
  const use = (open) => () => {
    picked = true;
    open().then((r) => {
      const a = !r.canceled && r.assets?.[0];
      if (!a) return resolve(null);
      if ((a.fileSize ?? a.size ?? 0) > MAX) throw new Error('O arquivo deve ter até 10 MB');
      let mimeType = a.mimeType === 'image/jpg' ? 'image/jpeg' : a.mimeType;
      if (!mimeType) {
        mimeType = a.base64?.startsWith('iVBOR') ? 'image/png' : 'image/jpeg';
      }
      resolve({ uri: a.uri, mimeType, base64: a.base64 || null });
    }).catch(reject);
  };

  const files = () => DocumentPicker.getDocumentAsync({
    type: ['image/jpeg', 'image/png', 'application/pdf'],
    copyToCacheDirectory: true,
  });

  Alert.alert(
    title,
    text,
    [
      { text: 'Voltar', style: 'cancel', onPress: () => { picked = true; resolve(null); } },
      doc
        ? { text: 'Escolher arquivo', onPress: use(files) }
        : { text: 'Galeria', onPress: use(gallery) },
      { text: 'Tirar foto agora', onPress: use(() => camera(!doc)) },
    ],
    { cancelable: true, onDismiss: () => { if (!picked) resolve(null); } }
  );
});

export const SELFIE = {
  title: 'Sua foto',
  text: 'Mostre o rosto inteiro, em lugar claro, sem capacete e sem óculos escuros.',
};
