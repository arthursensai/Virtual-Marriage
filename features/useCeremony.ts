'use client';
import { useCallback, useEffect, useState } from 'react';
import { getSupabase } from '@/lib/supabase';

export interface CeremonyRow {
  round: number;
  groom_accepted_at: string | null;
  bride_accepted_at: string | null;
  groom_signature: string | null;
  bride_signature: string | null;
  completed_at: string | null;
}

/** الموافقات والتوقيعات من قاعدة البيانات: المصدر الوحيد الموثوق */
export function useCeremony(weddingId: string, online: boolean) {
  const [row, setRow] = useState<CeremonyRow | null>(null);
  const [error, setError] = useState('');

  // التوقيعات لا تتراجع داخل الجولة: نتجاهل الأحداث القديمة أو المتأخرة
  const merge = useCallback((n: CeremonyRow) => {
    setRow((o) => {
      if (!o || n.round > o.round) return n;
      if (n.round < o.round) return o;
      return {
        round: o.round,
        groom_accepted_at: n.groom_accepted_at ?? o.groom_accepted_at,
        bride_accepted_at: n.bride_accepted_at ?? o.bride_accepted_at,
        groom_signature: n.groom_signature ?? o.groom_signature,
        bride_signature: n.bride_signature ?? o.bride_signature,
        completed_at: n.completed_at ?? o.completed_at,
      };
    });
  }, []);

  useEffect(() => {
    const sb = getSupabase();
    if (!sb || !online) return;
    const load = async () => {
      const { data } = await sb.from('ceremonies').select('*').eq('wedding_id', weddingId).maybeSingle();
      if (data) merge(data as CeremonyRow);
    };
    const ch = sb
      .channel(`ceremony-db:${weddingId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ceremonies', filter: `wedding_id=eq.${weddingId}` }, (p) => merge(p.new as CeremonyRow))
      .subscribe((s) => { if (s === 'SUBSCRIBED') void load(); });
    void load();
    return () => { void sb.removeChannel(ch); };
  }, [weddingId, online, merge]);

  const call = useCallback(async (fn: 'ceremony_start' | 'ceremony_act', args: object) => {
    const sb = getSupabase();
    if (!sb) return null;
    setError('');
    const { data, error: e } = await sb.rpc(fn, { p_wedding: weddingId, ...args });
    if (e) { setError('تعذّر الحفظ، حاول مرة أخرى.'); return null; }
    merge(data as CeremonyRow);
    return data as CeremonyRow;
  }, [weddingId, merge]);

  return {
    row,
    error,
    start: () => call('ceremony_start', {}),
    act: (round: number, signature: string | null = null) => call('ceremony_act', { p_round: round, p_signature: signature }),
  };
}
