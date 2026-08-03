import { Component, type ReactNode } from 'react';
import { View, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AlertTriangle } from 'lucide-react-native';
import { Button } from '@/components/ui/button';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
}

/**
 * Top-level crash guard. Before this existed, there was no React Error
 * Boundary anywhere in the app (confirmed via a full-codebase audit) —
 * any unhandled exception in any screen (a null dereference on a
 * missing Firestore field, a .map() over undefined, etc.) propagated
 * uncaught to React Native's default handler, producing a full white/
 * red-screen crash with no recovery path except force-quitting the app,
 * and no record of the failure anywhere.
 *
 * "Try Again" resets this boundary's own error state so React attempts
 * to re-render the children fresh — it does not reset app-level state
 * (Zustand stores, navigation history) or reload the JS bundle, since
 * this app doesn't include expo-updates (the package that provides
 * Updates.reloadAsync(), the standard way to hard-restart an Expo app's
 * JS runtime). A genuinely fresh app restart therefore still requires
 * the user to force-quit and relaunch; this screen's purpose is to
 * replace a hard crash with a recoverable, on-brand failure state and a
 * real chance to get back to a working screen without leaving the app.
 *
 * This intentionally does NOT include crash reporting (Sentry/
 * Crashlytics) — no such SDK is installed in this codebase, and adding
 * one is a real product/infra decision (which service, what PHI-
 * scrubbing policy for a healthcare app) that shouldn't be made
 * silently as part of a hardening pass. See the audit report for this
 * as an explicit recommendation.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: unknown) {
    // No crash-reporting SDK is installed (see class doc comment) — this
    // is the only record of the failure today. Deliberately logs just
    // the error, never component stack/props, which could contain PHI
    // (medicine names, diagnoses) pulled from screen state.
    console.error('[medora] Unhandled error caught by top-level boundary:', error);
  }

  handleTryAgain = () => {
    this.setState({ hasError: false });
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <SafeAreaView className="flex-1 bg-canvas">
        <View className="flex-1 items-center justify-center gap-4 px-8">
          <AlertTriangle size={40} color="#171717" />
          <Text className="text-center text-xl font-semibold text-ink">Something went wrong</Text>
          <Text className="text-center text-base text-neutral-600">
            Medora ran into an unexpected problem. Your saved medicines and reminders are safe — try again, or
            close and reopen the app if the problem continues.
          </Text>
          <Button label="Try Again" onPress={this.handleTryAgain} />
        </View>
      </SafeAreaView>
    );
  }
}
