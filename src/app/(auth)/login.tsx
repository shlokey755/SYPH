// src/app/(auth)/login.tsx
import { useRouter } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
} from 'react-native';
import { Shaped, ShapedPressable } from '../../components/shapes/Shaped';
import { useTheme } from '../../hooks/themeContext';
import { useAuth } from '../../hooks/useAuth';
import { looksLikeEmail } from '../../utils/auth';
import { MotionInput } from '../../components/MotionInput';

export default function LoginScreen() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const { login, resetPassword } = useAuth();
  const { themeColors } = useTheme();
  const router = useRouter();

  const handleLogin = async () => {
    if (!username.trim() || !password) {
      Alert.alert('Error', 'Please enter your username or email, and your password.');
      return;
    }

    setIsLoading(true);
    try {
      await login(username, password);
      router.replace('/(tabs)');
    } catch (error: any) {
      console.error('Login error:', error);
      Alert.alert('Login Failed', error.message || 'An error occurred during login.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    if (!looksLikeEmail(username)) {
      Alert.alert(
        'Reset your password',
        'Type the email address of your account in the first box, then tap "Forgot password?" again.\n\n' +
          'Accounts made with only a username have no email, so they cannot be reset. If you are still signed in ' +
          'somewhere, add an email under Me > Account email.'
      );
      return;
    }

    setIsLoading(true);
    try {
      await resetPassword(username);
      Alert.alert('Check your email', `If an account exists for ${username.trim()}, a reset link is on its way.`);
    } catch (error: any) {
      Alert.alert('Could not send reset email', error.message || 'Try again in a moment.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: themeColors.background }]}
      contentContainerStyle={styles.content}
    >
      <Text style={[styles.title, { color: themeColors.text }]}>SYPH</Text>
      <Text style={[styles.subtitle, { color: themeColors.subText }]}>
        Welcome Back
      </Text>

      <Shaped
        group="fields"
        focus
        style={[
          styles.input,
          { backgroundColor: themeColors.inputBg, borderColor: themeColors.border },
        ]}
      >
        <MotionInput
          style={[styles.inputText, { color: themeColors.text }]}
          placeholder="Username or email"
          placeholderTextColor={themeColors.subText}
          value={username}
          onChangeText={setUsername}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          editable={!isLoading}
        />
      </Shaped>

      <Shaped
        group="fields"
        focus
        style={[
          styles.input,
          { backgroundColor: themeColors.inputBg, borderColor: themeColors.border },
        ]}
      >
        <MotionInput
          style={[styles.inputText, { color: themeColors.text }]}
          placeholder="Enter Password"
          placeholderTextColor={themeColors.subText}
          secureTextEntry
          value={password}
          onChangeText={setPassword}
          autoCapitalize="none"
          editable={!isLoading}
        />
      </Shaped>

      <ShapedPressable
        group="buttons"
        style={({ pressed }) => [
          styles.button,
          { backgroundColor: themeColors.accent },
          { opacity: pressed ? 0.6 : 1 },
          isLoading && { opacity: 0.6 },
        ]}
        onPress={handleLogin}
        disabled={isLoading}
      >
        {isLoading ? (
          <ActivityIndicator color={themeColors.buttonText} />
        ) : (
          <Text style={[styles.buttonText, { color: themeColors.buttonText }]}>
            Login
          </Text>
        )}
      </ShapedPressable>

      <TouchableOpacity onPress={handleForgotPassword} disabled={isLoading}>
        <Text style={[styles.toggleText, { color: themeColors.subText }]}>Forgot password?</Text>
      </TouchableOpacity>

      <TouchableOpacity
        onPress={() => router.push('/(auth)/register')}
        disabled={isLoading}
      >
        <Text style={[styles.toggleText, { color: themeColors.accent }]}>
          Don't have an account? Register
        </Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  title: {
    fontSize: 32,
    fontWeight: 'bold',
    textAlign: 'center',
    marginBottom: 10,
  },
  subtitle: {
    fontSize: 16,
    textAlign: 'center',
    marginBottom: 40,
  },
  input: {
    padding: 15,
    marginBottom: 15,
    borderWidth: 1,
  },
  inputText: {
    fontSize: 16,
    padding: 0,
  },
  button: {
    padding: 15,
    alignItems: 'center',
    marginTop: 10,
  },
  buttonText: {
    fontSize: 16,
    fontWeight: 'bold',
  },
  toggleText: {
    textAlign: 'center',
    marginTop: 20,
    fontSize: 14,
  },
});