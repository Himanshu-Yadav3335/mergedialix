'use client';

import { useRef, useState, type FormEvent } from 'react';
import { CONTACT_TOPICS, contactSchema, type ContactResponse } from '@mergedialix/shared';
import { Icon } from '@/components/workspace-icons';
import { sendContact } from '@/lib/api';
import s from './contact.module.css';

export function ContactForm() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [length, setLength] = useState(0);
  const [receipt, setReceipt] = useState<ContactResponse | null>(null);
  const feedback = useRef<HTMLParagraphElement>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const parsed = contactSchema.safeParse({
      ...Object.fromEntries(fields),
      phone: String(fields.get('phone')).trim() || undefined,
      company: String(fields.get('company')).trim() || undefined,
    });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      setError(issue?.path[0] === 'phone' ? 'Enter a valid phone number, including the country code outside India.'
        : issue?.message ?? 'Check the form and try again.');
      const input = event.currentTarget.elements.namedItem(String(issue?.path[0]));
      if (input instanceof HTMLElement) input.focus();
      return;
    }
    setError('');
    setBusy(true);
    try {
      const response = await sendContact(parsed.data);
      if (!response?.accepted) throw new Error('We could not confirm your submission. Please try again.');
      setReceipt(response);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send your message. Please try again.');
    } finally {
      setBusy(false);
      requestAnimationFrame(() => feedback.current?.focus());
    }
  }

  if (receipt) return <section className={s.card} aria-labelledby="success">
    <div className={s.success}>
      <span><Icon name="arrow" size={28} /></span>
      <h2 id="success">Thank you for getting in touch.</h2>
      <p role="status" tabIndex={-1} ref={feedback}>
        {receipt.acknowledgementQueued
          ? 'Your message was submitted. Look for a confirmation email from Mergedialix.'
          : 'Your message was submitted, but we couldn’t confirm the receipt email. You don’t need to send it again.'}
      </p>
      <button onClick={() => { setLength(0); setReceipt(null); }}>Send another message</button>
    </div>
  </section>;

  return <form className={s.card} aria-labelledby="contact-heading" onSubmit={submit}>
    <h2 id="contact-heading">Send a message</h2>
    <fieldset disabled={busy} className={s.fields}>
      <label>Full name<input required name="name" autoComplete="name" maxLength={100} placeholder="Your name" /></label>
      <label>Email address<input required name="email" type="email" autoComplete="email" maxLength={254} placeholder="you@company.com" /></label>
      <label>Phone <span>(optional)</span><input name="phone" type="tel" autoComplete="tel" maxLength={25} placeholder="+91" /></label>
      <label>Company <span>(optional)</span><input name="company" autoComplete="organization" maxLength={100} placeholder="Company name" /></label>
      <label aria-hidden="true" className={s.trap}>Leave blank<input name="website" autoComplete="off" tabIndex={-1} /></label>
      <label className={s.wide}>What’s this about?
        <select name="topic" required defaultValue="">
          <option disabled value="">Select a topic</option>
          {CONTACT_TOPICS.map(topic => <option key={topic}>{topic}</option>)}
        </select>
      </label>
      <label className={s.wide}>Message <span className={s.count}>{length} / 3000</span>
        <textarea required name="message" rows={5} maxLength={3000} placeholder="How can we help?"
          aria-describedby="privacy-hint" onChange={e => setLength(e.target.value.length)} />
      </label>
    </fieldset>
    <p id="privacy-hint" className={s.hint}>Please leave out passwords, verification codes and customer details.</p>
    {error && <p role="alert" tabIndex={-1} ref={feedback} className={s.error}>{error}</p>}
    <button className={s.send} disabled={busy}>{busy ? 'Sending…' : 'Send message'} <Icon name="arrow" /></button>
  </form>;
}
