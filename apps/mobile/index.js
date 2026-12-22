import './src/webSetup';
// A tarefa de GPS precisa ser registrada antes de qualquer tela: o Android pode abrir só ela.
import './src/lib/tracking';
import './src/lib/acompanha';
import { registerRootComponent } from 'expo';
import App from './App';

registerRootComponent(App);
