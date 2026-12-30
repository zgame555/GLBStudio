import { useRef, useState } from 'react'
import {
  Check,
  Footprints,
  LoaderCircle,
  Server,
  Sparkles,
  Upload,
  WifiOff,
  X,
} from 'lucide-react'
import {
  KIMODO_DEFAULT_URL,
  KIMODO_MODELS,
  checkKimodoServer,
  type KimodoGenerateRequest,
  type KimodoServerStatus,
} from '../kimodo'
import { translate, type Lang } from '../languages'

export interface KimodoPanelProps {
  lang: Lang
  hasSkeleton: boolean
  hasCurrentClip: boolean
  currentClipName: string
  onImportMotionFile: (file: File, autoCleanup: boolean) => Promise<void>
  onGenerateKimodo: (serverUrl: string, req: KimodoGenerateRequest, autoCleanup: boolean) => Promise<void>
  onRunFootCleanup: (velThresh: number, heightThresh: number) => void
  onClose: () => void
}

const URL_STORAGE_KEY = 'glb-parts-studio.kimodoUrl'

export function KimodoPanel({
  lang,
  hasSkeleton,
  hasCurrentClip,
  currentClipName,
  onImportMotionFile,
  onGenerateKimodo,
  onRunFootCleanup,
  onClose,
}: KimodoPanelProps) {
  const t = (th: string, en: string) => translate(lang, th, en)
  const fileRef = useRef<HTMLInputElement>(null)

  const [serverUrl, setServerUrl] = useState(() => {
    try {
      return localStorage.getItem(URL_STORAGE_KEY) || KIMODO_DEFAULT_URL
    } catch {
      return KIMODO_DEFAULT_URL
    }
  })
  const [serverStatus, setServerStatus] = useState<KimodoServerStatus | null>(null)
  const [checking, setChecking] = useState(false)

  const [prompt, setPrompt] = useState('A person walks forward and waves cheerfully')
  const [model, setModel] = useState<string>(KIMODO_MODELS[0])
  const [duration, setDuration] = useState(4)
  const [steps, setSteps] = useState(50)
  const [seed, setSeed] = useState(42)
  const [autoCleanup, setAutoCleanup] = useState(true)
  const [generating, setGenerating] = useState(false)
  const [genError, setGenError] = useState('')

  const [velThresh, setVelThresh] = useState(0.28)
  const [heightThresh, setHeightThresh] = useState(0.08)

  const handleUrlChange = (val: string) => {
    setServerUrl(val)
    try {
      localStorage.setItem(URL_STORAGE_KEY, val)
    } catch {}
  }

  const handleTestConnection = async () => {
    setChecking(true)
    setGenError('')
    const st = await checkKimodoServer(serverUrl)
    setServerStatus(st)
    setChecking(false)
  }

  const handleGenerate = async () => {
    if (!prompt.trim() || !hasSkeleton || generating) return
    setGenerating(true)
    setGenError('')
    try {
      await onGenerateKimodo(
        serverUrl,
        {
          prompt: prompt.trim(),
          duration,
          model,
          seed,
          diffusionSteps: steps,
          postprocess: true,
        },
        autoCleanup,
      )
    } catch (e: any) {
      setGenError(e?.message || String(e))
    } finally {
      setGenerating(false)
    }
  }

  return (
    <div className="modal kimodoModalWrap" onClick={onClose}>
      <div className="card kimodoModal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="openposeHead">
          <div>
            <h2>{t('Kimodo AI · BVH / NPZ & แก้เท้าลื่น', 'Kimodo AI · BVH / NPZ & Foot Cleanup')}</h2>
            <small>
              {t(
                'นำเข้าไฟล์ .npz / .bvh จาก NVIDIA Kimodo, เชื่อมเซิร์ฟเวอร์ Text-to-Motion หรือแก้เท้าลื่นอัตโนมัติแบบออฟไลน์',
                'Import NVIDIA Kimodo .npz / .bvh files, connect a Text-to-Motion server, or run offline foot-skate cleanup.',
              )}
            </small>
          </div>
          <button type="button" className="icon" title={t('ปิด', 'Close')} onClick={onClose}>
            <X />
          </button>
        </div>

        <input
          ref={fileRef}
          hidden
          type="file"
          accept=".npz,.bvh,.fbx,.glb,.vrm"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void onImportMotionFile(f, autoCleanup)
            e.target.value = ''
          }}
        />

        <div className="kimodoGrid">
          {/* 1. Import .npz / .bvh */}
          <section className="kimodoCard">
            <h3>
              <Upload size={15} />
              {t('นำเข้า Kimodo (.npz) / BVH (.bvh)', 'Import Kimodo (.npz) / BVH (.bvh)')}
            </h3>
            <p className="kimodoDesc">
              {t(
                'รองรับโครงสร้าง somaskel77, somaskel30, smplx22 และ BVH ทั่วไป — แปลงชื่อกระดูกและสเกลซม.→เมตรอัตโนมัติ',
                'Supports somaskel77, somaskel30, smplx22, and standard BVH — auto-normalizes bone names & cm→m scale.',
              )}
            </p>
            <label className="kimodoCheck">
              <input
                type="checkbox"
                checked={autoCleanup}
                onChange={(e) => setAutoCleanup(e.target.checked)}
              />
              <span>{t('แก้เท้าลื่นอัตโนมัติหลังนำเข้า', 'Auto foot-skate cleanup on import')}</span>
            </label>
            <button
              type="button"
              className="primary block"
              disabled={!hasSkeleton}
              onClick={() => fileRef.current?.click()}
            >
              <Upload />
              {t('เลือกไฟล์ .npz / .bvh / .fbx / .glb', 'Choose .npz / .bvh / .fbx / .glb')}
            </button>
          </section>

          {/* 2. Offline Foot-Skate Cleanup */}
          <section className="kimodoCard">
            <h3>
              <Footprints size={15} />
              {t('แก้เท้าลื่นอัตโนมัติ (ออฟไลน์)', 'Auto foot-skate cleanup (offline)')}
            </h3>
            <p className="kimodoDesc">
              {hasCurrentClip
                ? t('คลิปปัจจุบัน: ', 'Active clip: ') + currentClipName
                : t('ยังไม่มีคลิปแอนิเมชันบน Timeline', 'No active animation clip on Timeline')}
            </p>
            <label className="field">
              <span>
                {t('ความเร็วเท้าแตะพื้น', 'Contact speed')}: {velThresh.toFixed(2)} m/s
              </span>
              <input
                type="range"
                min={0.05}
                max={0.8}
                step={0.02}
                value={velThresh}
                onChange={(e) => setVelThresh(+e.target.value)}
              />
            </label>
            <label className="field">
              <span>
                {t('ระยะสูงจากพื้น', 'Floor height margin')}: {(heightThresh * 100).toFixed(0)} cm
              </span>
              <input
                type="range"
                min={0.02}
                max={0.2}
                step={0.01}
                value={heightThresh}
                onChange={(e) => setHeightThresh(+e.target.value)}
              />
            </label>
            <button
              type="button"
              className="primary block"
              disabled={!hasSkeleton || !hasCurrentClip}
              onClick={() => onRunFootCleanup(velThresh, heightThresh)}
            >
              <Footprints />
              {t('แก้เท้าลื่นอัตโนมัติ', 'Run foot-skate cleanup')}
            </button>
          </section>

          {/* 3. Kimodo Text-to-Motion Server Bridge */}
          <section className="kimodoCard wide">
            <h3>
              <Server size={15} />
              {t('สร้างแอนิเมชันจากข้อความ (Kimodo Server)', 'Text-to-Motion (Kimodo Server)')}
              <div className="flex" />
              {serverStatus && (
                <span className={'kimodoPill ' + (serverStatus.ok ? 'ok' : 'off')}>
                  {serverStatus.ok ? <Check size={12} /> : <WifiOff size={12} />}
                  {serverStatus.ok
                    ? t('เชื่อมต่อแล้ว', 'Connected') + (serverStatus.device ? ` (${serverStatus.device})` : '')
                    : t('ออฟไลน์', 'Offline')}
                </span>
              )}
            </h3>

            <div className="kimodoUrlRow">
              <input
                name="kimodo-server-url"
                autoComplete="off"
                value={serverUrl}
                onChange={(e) => handleUrlChange(e.target.value)}
                placeholder="http://127.0.0.1:7865"
              />
              <button type="button" className="secondary" disabled={checking} onClick={() => void handleTestConnection()}>
                {checking ? <LoaderCircle className="spin" /> : <Server />}
                {t('ตรวจการเชื่อมต่อ', 'Check server')}
              </button>
            </div>

            {serverStatus && !serverStatus.ok && (
              <div className="kimodoHint">
                {t(
                  'ยังไม่พบ Kimodo backend (ต้องใช้ NVIDIA GPU + nv-tlabs/kimodo) — รันบนเครื่องเซิร์ฟเวอร์ด้วย:',
                  'Kimodo backend not reachable (requires NVIDIA GPU + nv-tlabs/kimodo). Run on your backend host:',
                )}{' '}
                <code>python scripts/kimodo-server.py --port 7865</code>
              </div>
            )}

            <label className="field">
              <span>{t('คำสั่งท่าทาง (Text Prompt)', 'Motion prompt')}</span>
              <textarea
                rows={2}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="A person walks forward, jumps, and lands cleanly"
              />
            </label>

            <div className="kimodoParams">
              <label className="field">
                <span>{t('โมเดล', 'Model')}</span>
                <select value={model} onChange={(e) => setModel(e.target.value)}>
                  {KIMODO_MODELS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>{t('ความยาว (วินาที)', 'Duration (s)')}</span>
                <input
                  type="number"
                  min={1}
                  max={10}
                  step={0.5}
                  value={duration}
                  onChange={(e) => setDuration(Math.max(1, Math.min(10, +e.target.value || 4)))}
                />
              </label>
              <label className="field">
                <span>Steps</span>
                <input
                  type="number"
                  min={10}
                  max={100}
                  step={5}
                  value={steps}
                  onChange={(e) => setSteps(Math.max(10, Math.min(100, +e.target.value || 50)))}
                />
              </label>
              <label className="field">
                <span>Seed</span>
                <input
                  type="number"
                  min={0}
                  max={999999}
                  value={seed}
                  onChange={(e) => setSeed(Math.max(0, +e.target.value || 0))}
                />
              </label>
            </div>

            {genError && <div className="gcdErrorNote">{genError}</div>}

            <button
              type="button"
              className="primary block"
              disabled={!hasSkeleton || !prompt.trim() || generating}
              onClick={() => void handleGenerate()}
            >
              {generating ? <LoaderCircle className="spin" /> : <Sparkles />}
              {generating
                ? t('กำลังสร้างแอนิเมชัน...', 'Generating motion...')
                : t('สร้างแอนิเมชันด้วย Kimodo', 'Generate with Kimodo')}
            </button>
          </section>
        </div>
      </div>
    </div>
  )
}
