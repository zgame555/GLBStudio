import { Box, Mouse, Move, ShieldCheck, Triangle, ZoomIn } from 'lucide-react'
import type { Model } from '../../model'
import { num, size } from '../ui/Primitives'

export interface FooterBarProps {
  t: (th: string, en: string) => string
  m?: Model
  pose: boolean
  autosaveTime: string
}

export function FooterBar({ t, m, pose, autosaveTime }: FooterBarProps) {
  return (
    <footer>
      <span className="ready" />
      {t('พร้อมใช้งาน', 'Ready')}
      <i />
      {size(m?.size || 0)}
      <i />
      <Triangle />
      {num(m?.count || 0)} tris
      <i />
      <Box />
      {num(m?.stats.vertices || 0)} verts
      {autosaveTime && (
        <>
          <i />
          <span className="autosaveTag">
            {t('บันทึกอัตโนมัติ', 'Autosaved')} {autosaveTime}
          </span>
        </>
      )}
      <div className="flex" />
      <div className="hints">
        <Mouse />
        {pose && m?.stats.bones
          ? t('ลากอาวุธหรือข้อต่อ', 'Drag gear or joints')
          : t('ลากเพื่อหมุน', 'Drag to orbit')}
        <Move />
        {pose && m?.stats.bones
          ? t('↑ ↓ เลื่อนข้อต่อ', '↑ ↓ Move joint')
          : t('คลิกขวาลากเพื่อเลื่อน', 'Right drag to pan')}
        <ZoomIn />
        {t('เลื่อนเพื่อซูม', 'Scroll to zoom')}
      </div>
      <div className="flex" />
      <span className="local">
        <ShieldCheck />
        {t('ประมวลผลในเครื่อง', 'Local processing')}
      </span>
    </footer>
  )
}
