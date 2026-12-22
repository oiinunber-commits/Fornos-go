import './src/webSetup';
// A tarefa de GPS precisa ser registrada antes de qualquer tela: o Android pode abrir só ela.
import './src/lib/tracking';
import { registerRootComponent } from 'expo';
import App from './App';

registerRootComponent(App);
