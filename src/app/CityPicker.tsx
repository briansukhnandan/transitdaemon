import { useEffect, useRef, useState } from 'react';
import { cities } from '../lib/transit/cities';
import type { City } from '../lib/transit/types';
import styles from './page.module.css';

const paths = {
  pin: 'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
  down: 'm6 9 6 6 6-6',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6',
  close: 'M6 6l12 12M6 18 18 6',
  check: 'm4 12 5 5L20 6',
};

function Icon({ name }: { name: keyof typeof paths }) {
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]}/>
  </svg>;
}

const storageKey = 'transitdaemon.city';
const alphabetical = [...cities].sort((a, b) => a.name.localeCompare(b.name));

export default function CityPicker({ city, onSelect }: { city: City; onSelect: (city: City) => void }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const term = query.trim().toLowerCase();
  const matches = alphabetical.filter(c =>
    [c.name, c.agency, c.id].some(value => value.toLowerCase().includes(term)));

  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      const previous = cities.find(c => c.id === saved);
      if (previous) onSelect(previous);
    } catch {
      // Browsers may disable local storage.
    }
  }, [onSelect]);

  useEffect(() => {
    if (!open) return;
    const panel = dialog.current!;
    function position() {
      const rect = trigger.current!.getBoundingClientRect();
      panel.style.setProperty('--picker-left', rect.left + 'px');
      panel.style.setProperty('--picker-width', rect.width + 'px');
      panel.style.setProperty('--picker-top', Math.min(rect.bottom + 8, Math.max(12, window.innerHeight - 380)) + 'px');
    }
    position();
    panel.showModal();
    if (window.matchMedia('(min-width: 641px)').matches) search.current?.focus();
    window.addEventListener('resize', position);
    return () => window.removeEventListener('resize', position);
  }, [open]);

  function select(next: City) {
    onSelect(next);
    dialog.current?.close();
    try {
      localStorage.setItem(storageKey, next.id);
    } catch {
      // Selection still works for this visit.
    }
  }

  return <>
    <button ref={trigger} className={styles.cityTrigger} aria-expanded={open} aria-haspopup="dialog"
      aria-label={`Choose a city, ${city.name}, ${city.agency}`} onClick={() => setOpen(true)}>
      <Icon name="pin"/>
      <span><strong>{city.name}</strong><span className={styles.cityAgency}>{city.agency} · {city.service}</span></span>
      <Icon name="down"/>
    </button>
    <dialog ref={dialog} className={styles.cityDialog} aria-label="Choose a city"
      onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}
      onClose={() => { setOpen(false); setQuery(''); }}
      onKeyDown={event => {
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
        event.preventDefault();
        const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button[data-city]'));
        const index = items.findIndex(item => item === document.activeElement);
        if (event.key === 'ArrowDown') items[(index + 1) % items.length]?.focus();
        else if (index === 0) search.current?.focus();
        else items.at(index < 0 ? -1 : index - 1)?.focus();
      }}>
      <div className={styles.cityPanel}>
        <div className={styles.sheetHeader}>
          <strong>Choose a city</strong>
          <button aria-label="Close" onClick={() => dialog.current?.close()}><Icon name="close"/></button>
        </div>
        <label className={styles.citySearch}>
          <Icon name="search"/>
          <input ref={search} type="search" aria-label="Search cities or agencies" placeholder="Search cities or agencies"
            value={query} onChange={event => setQuery(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Enter' && matches.length === 1) select(matches[0]);
            }}/>
        </label>
        <div className={styles.cityResults}>
          {matches.map(c => <button key={c.id} data-city aria-current={city.id === c.id}
            onClick={() => select(c)}>
            <span>{c.name}</span><span className={styles.agencyCode}>{c.agency}</span>
            {city.id === c.id && <Icon name="check"/>}
          </button>)}
          {!matches.length && <p role="status">No matching cities or agencies.</p>}
        </div>
      </div>
    </dialog>
  </>;
}
