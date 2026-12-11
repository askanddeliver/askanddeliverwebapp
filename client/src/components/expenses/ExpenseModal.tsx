import type { ReactNode } from 'react';
import { X } from 'lucide-react';

interface ExpenseModalProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
}

export function ExpenseModal({ title, onClose, children }: ExpenseModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 sm:items-center">
      <div
        className="card w-full max-w-lg"
        role="dialog"
        aria-modal="true"
        aria-labelledby="expense-modal-title"
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 id="expense-modal-title" className="text-lg font-semibold text-gray-900">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
