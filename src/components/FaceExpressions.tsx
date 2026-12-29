import { RotateCcw, Smile } from 'lucide-react'
import { Lang, translate } from '../languages'
import type { FaceRig } from '../vrm'

interface FaceExpressionsProps {
  face: FaceRig
  isVrm: boolean
  weights: Record<string, number>
  lang: Lang
  onChange: (weights: Record<string, number>) => void
}

/** [Thai, English] labels for the expressions built into the anime characters. */
const LABELS: Record<string, readonly [string, string]> = {
  blink: ['กะพริบตา', 'Blink'],
  happy: ['ยิ้ม', 'Smile'],
  surprised: ['ตกใจ', 'Surprised'],
  angry: ['โกรธ', 'Angry'],
  sad: ['เศร้า', 'Sad'],
  blinkLeft: ['ขยิบตา', 'Wink'],
}
const MAX_SLIDERS = 14

export function FaceExpressions({ face, isVrm, weights, lang, onChange }: FaceExpressionsProps) {
  const t = (th: string, en: string) => translate(lang, th, en)
  const label = (name: string) => (LABELS[name] && !isVrm ? t(...LABELS[name]) : name)
  const isOnly = (name: string) =>
    weights[name] === 1 && Object.entries(weights).every(([key, value]) => key === name || !value)

  return (
    <>
      <div className="sectionLabel">
        <Smile />
        <h3>{isVrm ? t('สีหน้า VRM', 'VRM Expressions') : t('สีหน้า', 'Expressions')}</h3>
        <div className="flex" />
        <button
          className="icon"
          title={t('คืนค่า', 'Reset')}
          aria-label={t('คืนค่า', 'Reset')}
          onClick={() => onChange({})}
        >
          <RotateCcw />
        </button>
      </div>
      {!isVrm && (
        <div className="poseGrid faceGrid">
          {face.expressions.map(({ name }) => (
            <button
              key={name}
              className={'secondary ' + (isOnly(name) ? 'accent' : '')}
              aria-pressed={isOnly(name)}
              onClick={() => onChange(isOnly(name) ? {} : { [name]: 1 })}
            >
              {label(name)}
            </button>
          ))}
        </div>
      )}
      <div className="vrmExprList">
        {face.expressions.slice(0, MAX_SLIDERS).map(({ name }) => (
          <label key={name} className="texSlider">
            <div>
              <span>{label(name)}</span>
              <small>{Math.round((weights[name] ?? 0) * 100)}%</small>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={weights[name] ?? 0}
              onChange={(e) => onChange({ ...weights, [name]: +e.target.value })}
            />
          </label>
        ))}
      </div>
    </>
  )
}
