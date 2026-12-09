import { Pin } from 'lucide-react';

interface TodoToggleProps {
  pressed: boolean;
  onToggle: () => void;
  disabled?: boolean;
}

export function TodoToggle({ pressed, onToggle, disabled = false }: TodoToggleProps) {
  const label = pressed ? 'On to-do' : 'Add to to-do';
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onToggle();
      }}
      className={`flex-shrink-0 rounded-lg p-1.5 transition-colors disabled:cursor-wait disabled:opacity-50 ${
        pressed
          ? 'text-primary-700 hover:bg-primary-50'
          : 'text-gray-400 hover:bg-gray-100 hover:text-gray-700'
      }`}
    >
      <Pin className={`h-3.5 w-3.5 ${pressed ? 'fill-current' : ''}`} />
    </button>
  );
}
