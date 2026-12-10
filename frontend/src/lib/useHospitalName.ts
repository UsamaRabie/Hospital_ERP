'use client';

import { useEffect, useState } from 'react';
import { hospitalApi } from './api';
import { HOSPITAL_NAME, HOSPITAL_NAME_AR } from './branding';

/* The hospital name shown in the UI follows what the hospital admin set in
   settings, not the build-time environment. The public info endpoint needs no
   auth, so the login screen gets the same name as the signed-in app.

   One module-level cache + one in-flight request: every Header/Footer/Title
   instance shares the same fetch instead of each firing its own. */

interface HospitalNames {
  ar: string;
  en: string;
}

const FALLBACK: HospitalNames = { ar: HOSPITAL_NAME_AR, en: HOSPITAL_NAME };

let cache: HospitalNames | null = null;
let inflight: Promise<HospitalNames> | null = null;
const listeners = new Set<(names: HospitalNames) => void>();

async function loadNames(): Promise<HospitalNames> {
  if (cache) return cache;
  if (!inflight) {
    inflight = hospitalApi
      .getPublicInfo()
      .then((res) => {
        const hospital = res.data?.hospital || {};
        const names: HospitalNames = {
          ar: String(hospital.name || '').trim() || FALLBACK.ar,
          en: String(hospital.nameEn || '').trim() || FALLBACK.en,
        };
        cache = names;
        listeners.forEach((fn) => fn(names));
        return names;
      })
      .catch(() => FALLBACK)
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

/** Call after the settings screen saves a new name. */
export function refreshHospitalNames(): void {
  cache = null;
}

export function useHospitalNames(): HospitalNames {
  const [names, setNames] = useState<HospitalNames>(cache ?? FALLBACK);

  useEffect(() => {
    let alive = true;
    listeners.add(setNames);
    loadNames().then((loaded) => {
      if (alive) setNames(loaded);
    });
    return () => {
      alive = false;
      listeners.delete(setNames);
    };
  }, []);

  return names;
}

/** Keeps the browser tab title in step with the edited name. */
export function useHospitalDocumentTitle(): void {
  const { ar } = useHospitalNames();
  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.title = `${ar} | نظام إدارة المستشفى`;
  }, [ar]);
}
