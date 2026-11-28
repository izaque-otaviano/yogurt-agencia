import { useEffect, useState } from 'react'
import { verdictOf, type TrackStats } from '../../../shared/audioCheck'
import { audioCheckLabels } from '../audioCheckLabels'
import { Modal, ModalClose } from './Modal'
import { InlineError } from './InlineError'

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`

/** What each saved track holds, measured: tells a poor recording from a poor transcript */
export function AudioCheck({ id, onClose }: { id: string; onClose: () => void }) {
  const l = audioCheckLabels()
  const [stats, setStats] = useState<TrackStats[] | 'failed'>()
  const load = () => { setStats(undefined); window.yogurt.audio.check(id).then(setStats, () => setStats('failed')) }
  useEffect(load, [id])
  return (
    <Modal testId="audio-check" title={l.title} description={l.description} onCancel={onClose}>
      <div className="audio-check-body">
        {stats === undefined ? <p className="text-sm text-muted">{l.loading}</p>
          : stats === 'failed' ? <InlineError testId="audio-check-failed" className="inline-error-in-dialog"><span>{l.failed}</span> <button className="workspace-button" onClick={load}>{l.retry}</button></InlineError>
          : !stats.some((s) => s.file) ? <p data-testid="audio-check-none" className="text-sm text-muted">{l.none}</p>
          : <ul className="audio-check-list">{stats.map((s) => {
            const v = verdictOf(s)
            return <li key={s.track} data-testid={`audio-check-${s.track}`} data-verdict={v} className="audio-check-track">
              <strong>{l[s.track]}</strong>
              {s.file && <dl className="audio-check-numbers">
                <div><dt>{l.length}</dt><dd>{mmss(s.seconds)}</dd></div>
                <div><dt>{l.sound}</dt><dd>{s.activePct}%</dd></div>
                <div><dt>{l.level}</dt><dd>{s.activeDb} dB</dd></div>
                <div><dt>{l.peak}</dt><dd>{s.peakDb} dB</dd></div>
                <div><dt>{l.clipped}</dt><dd>{s.clippedPct}%</dd></div>
              </dl>}
              <p className={`audio-check-verdict ${v === 'ok' ? '' : 'audio-check-bad'}`}>{l.verdict[v]}</p>
            </li>
          })}</ul>}
        <div className="mt-3 flex justify-end"><ModalClose className="workspace-button">{l.close}</ModalClose></div>
      </div>
    </Modal>
  )
}
