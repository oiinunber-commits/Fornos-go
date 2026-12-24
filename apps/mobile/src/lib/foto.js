import { Alert, Platform } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';

const MAX = 10 * 1024 * 1024;
async function camera(front) {
  if (Platform.OS !== 'web' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) throw new Error('Autorize a câmera nas permissões do app, ou escolha uma foto da galeria.');
  return ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.5, cameraType: front ? ImagePicker.CameraType.front : ImagePicker.CameraType.back });
}
/** Tirar foto na hora, escolher da galeria ou, em `doc`, um arquivo. Devolve null se a pessoa desistir. */
export const getPhoto = ({ title, text, doc }) => new Promise((resolve, reject) => {
  const use = (open) => () => open().then((r) => {
    const a = !r.canceled && r.assets[0]; if (!a) return resolve(null);
    if ((a.fileSize ?? a.size ?? 0) > MAX) throw new Error('O arquivo deve ter até 10 MB');
    resolve({ uri: a.uri, mimeType: a.mimeType || 'image/jpeg' });
  }).catch(reject);
  const files = () => DocumentPicker.getDocumentAsync({ type: ['image/jpeg', 'image/png', 'application/pdf'], copyToCacheDirectory: true });
  Alert.alert(title, text, [{ text: 'Voltar', style: 'cancel', onPress: () => resolve(null) },
    doc ? { text: 'Escolher arquivo', onPress: use(files) } : { text: 'Galeria', onPress: use(() => ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.5 })) },
    { text: 'Tirar foto agora', onPress: use(() => camera(!doc)) }]);
});
export const SELFIE = { title: 'Sua foto', text: 'Mostre o rosto inteiro, em lugar claro, sem capacete e sem óculos escuros.' };
