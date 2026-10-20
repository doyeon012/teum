import { Text } from 'react-native';

// 앱(iOS·안드로이드) 구글 로그인은 expo-auth-session 으로 붙인다. 앱 빌드 단계(③)에서 클라이언트 ID 와 함께.
type Props = { onIdToken: (idToken: string) => void };

export function GoogleSignIn(_props: Props) {
  return <Text>앱 로그인은 앱 빌드 단계에서 붙여요. 지금은 웹에서 로그인해 주세요.</Text>;
}
