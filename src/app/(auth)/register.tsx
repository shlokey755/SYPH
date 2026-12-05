// src/app/(auth)/register.tsx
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
import { validateEmail, validatePassword, validateUsername } from '../../utils/auth';
import { MotionInput } from '../../components/MotionInput';

export default function RegisterScreen() {
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const { register } = useAuth();
  const { themeColors } = useTheme();
  const router = useRouter();

  const handleRegister = async () => {
    const problem =
      validateUsername(username) ?? (email.trim() ? validateEmail(email) : null) ?? validatePassword(password);
    if (problem) {
      Alert.alert('Check your details', problem);
      return;
    }

    setIsLoading(true);
    try {
      await register(username, password, email);
      // Registering signs the new account in, so go straight to the app.
      router.replace('/(tabs)');
    } catch (error: any) {
      Alert.alert('Registration Failed', error.message || 'An error occurred during registration.');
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
        Create New Account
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
          placeholder="Choose a username"
          placeholderTextColor={themeColors.subText}
          value={username}
          onChangeText={setUsername}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={20}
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
          placeholder="Email (optional, lets you reset your password)"
          placeholderTextColor={themeColors.subText}
          value={email}
          onChangeText={setEmail}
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
          placeholder="Password (at least 6 characters)"
          placeholderTextColor={themeColors.subText}
          secureTextEntry
          value={password}
          onChangeText={setPassword}
          autoCapitalize="none"
          editable={!isLoading}
        />
      </Shaped>

      <Text style={[styles.hint, { color: themeColors.subText }]}>
        With an email you sign in using that email. Without one you sign in with your username and cannot reset a
        forgotten password.
      </Text>

      <ShapedPressable
        group="buttons"
        style={({ pressed }) => [
          styles.button,
          { backgroundColor: themeColors.accent },
          { opacity: pressed ? 0.6 : 1 },
          isLoading && { opacity: 0.6 },
        ]}
        onPress={handleRegister}
        disabled={isLoading}
      >
        {isLoading ? (
          <ActivityIndicator color={themeColors.buttonText} />
        ) : (
          <Text style={[styles.buttonText, { color: themeColors.buttonText }]}>
            Register
          </Text>
        )}
      </ShapedPressable>

      <TouchableOpacity
        onPress={() => router.replace('/login')}
        disabled={isLoading}
      >
        <Text style={[styles.toggleText, { color: themeColors.accent }]}>
          Already have an account? Login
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
  hint: {
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 4,
  },
  toggleText: {
    textAlign: 'center',
    marginTop: 20,
    fontSize: 14,
  },
});