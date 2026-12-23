'use client';

import { useId, useState, type ComponentProps } from 'react';

type PasswordFieldProps = Pick<ComponentProps<'input'>, 'value' | 'onChange' | 'minLength' | 'name'> & {
  label: string;
  autoComplete: 'current-password' | 'new-password';
};

export function PasswordField({ label, ...input }: PasswordFieldProps) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const action = (visible ? 'Hide ' : 'Show ') + (input.name === 'confirm' ? 'password confirmation' : label.toLowerCase());

  return <div>
    <label htmlFor={id} className="block text-sm font-medium">{label}</label>
    <div className="relative mt-1">
      <input {...input} id={id} type={visible ? 'text' : 'password'} required
        spellCheck={false} autoCapitalize="none" autoCorrect="off"
        aria-describedby={input.minLength ? id + '-hint' : undefined}
        className="w-full rounded-md border border-slate-300 bg-white py-2 pl-3 pr-12 text-sm focus:border-blue-600 focus:outline-none [&::-ms-reveal]:hidden" />
      <button type="button" aria-label={action} aria-controls={id} title={action}
        className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-md text-slate-500 hover:text-blue-700 focus-visible:outline-2 focus-visible:outline-blue-600"
        onMouseDown={event => event.preventDefault()}
        onClick={() => setVisible(current => !current)}>
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          {visible ? <path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a19 19 0 0 1-3 4M6 6.5A18 18 0 0 0 2 12s3.5 7 10 7a10 10 0 0 0 5.5-1.6M10 10a3 3 0 0 0 4 4" /> :
            <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></>}
        </svg>
      </button>
    </div>
    {input.minLength && <span id={id + '-hint'} className="text-xs text-slate-600">Use at least {input.minLength} characters.</span>}
  </div>;
}
