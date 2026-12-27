import { useNavigation, usePreventRemove } from "expo-router/react-navigation";

import { openConfirmation } from "../../confirm/open-confirmation";

type LeaveQuestion = {
  title: string;
  body: string;
  confirm: string;
  cancel: string;
};

// What a timer is measuring lives on its screen only, so leaving the screen
// drops it. Dismissing the question stays.
export function useAskBeforeLeaving(isMeasuring: boolean, question: LeaveQuestion) {
  const navigation = useNavigation();

  usePreventRemove(isMeasuring, ({ data }) => {
    void (async () => {
      const leaves = await openConfirmation(
        `${question.title}\n\n${question.body}`,
        question.confirm,
        question.cancel,
      );
      if (leaves) {
        // Runs after the native prompt has closed.
        requestAnimationFrame(() => {
          navigation.dispatch(data.action);
        });
      }
    })();
  });
}
