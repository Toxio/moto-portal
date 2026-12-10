import { useFieldValidation } from './fieldValidation';
import { cn } from '@/lib/utils';

type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

export function Input({ className, ...props }: InputProps) {
  const feedback = useFieldValidation(props.name);
  return (
    <>
      <input
        className={cn(
          'bg-secondary/50 placeholder:text-muted focus:border-accent focus:ring-accent w-full rounded-lg border border-white/10 px-4 py-2.5 text-white transition outline-none focus:ring-1',
          props.type === 'number' &&
            '[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none',
          className,
        )}
        {...props}
        {...feedback.attributes}
      />
      {feedback.message && (
        <span id={feedback.id} role="alert" className="block text-sm text-red-400">
          {feedback.message}
        </span>
      )}
    </>
  );
}
