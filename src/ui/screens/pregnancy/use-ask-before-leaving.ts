import { usePreventRemove } from "expo-router/react-navigation";
import { useState } from "react";

import { openConfirmation } from "../../confirm/open-confirmation";

type LeaveQuestion = {
  title: string;
  body: string;
  confirm: string;
  cancel: string;
};

// What a timer is measuring, or a form holds unsaved, lives on its screen only, so
// leaving the screen drops it. Dismissing the question stays.
export function useAskBeforeLeaving(wouldLose: boolean, question: LeaveQuestion) {
  const [isLeaving, setIsLeaving] = useState(false);

  usePreventRemove(wouldLose && !isLeaving, ({ repeat }) => {
    void (async () => {
      const leaves = await openConfirmation(
        `${question.title}\n\n${question.body}`,
        question.confirm,
        question.cancel,
      );
      if (leaves) {
        // Runs after the native prompt has closed.
        requestAnimationFrame(() => {
          setIsLeaving(true);
          repeat();
        });
      }
    })();
  });
}
