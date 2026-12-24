import React from 'react';
import { TouchableOpacity as Base } from 'react-native';
import { click } from './lib/toque';

/** O mesmo botão do React Native, com o som do app. */
export const TouchableOpacity = ({ onPress, ...rest }) => <Base {...rest} onPress={onPress && ((e) => { click(); onPress(e); })} />;
