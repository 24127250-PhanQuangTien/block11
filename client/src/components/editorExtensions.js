import { Extension } from '@tiptap/react';

// Some browsers (Safari) fire compositionend *before* the keydown of the Enter that confirmed an IME
// candidate (Vietnamese Telex/VNI composition, also CJK). Without this guard that Enter would send the message.
let lastCompositionEnd = 0;
export const imeDomEvents = {
  compositionend: () => {
    lastCompositionEnd = Date.now();
    return false;
  },
};

// Enter sends (except inside a list, where Enter adds an item); Shift+Enter is StarterKit's hard break.
export const SubmitOnEnter = Extension.create({
  name: 'submitOnEnter',
  priority: 1000,
  addOptions() {
    return { onSubmit: null };
  },
  addKeyboardShortcuts() {
    return {
      Enter: () => {
        if (this.editor.view.composing || Date.now() - lastCompositionEnd < 80) return false;
        if (this.editor.isActive('listItem')) return false;
        this.options.onSubmit?.();
        return true;
      },
    };
  },
});
