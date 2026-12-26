// The import/export layers return English diagnostics, sometimes prefixed by
// Thai. Preserve the source names and technical identifiers in each message.
type Message = readonly [th: string, zh: string, ja: string, ko: string, en?: string]
const messages = new Map<string, Message>([
  [
    'Invalid GLB 2.0 file',
    [
      'ไฟล์ GLB 2.0 ไม่ถูกต้องหรือไม่สมบูรณ์',
      'GLB 2.0 文件无效或不完整。',
      'GLB 2.0 ファイルが無効または不完全です。',
      'GLB 2.0 파일이 잘못되었거나 불완전합니다.',
    ],
  ],
  [
    'Embed external resources first',
    [
      'กรุณาฝังทรัพยากรภายนอกทั้งหมดไว้ในไฟล์ GLB ก่อน',
      '请先将外部资源嵌入 GLB 文件。',
      '先に外部リソースを GLB に埋め込んでください。',
      '먼저 외부 리소스를 GLB 파일에 포함하세요.',
    ],
  ],
  [
    'At most 4 bone weights per vertex',
    [
      'รองรับน้ำหนักกระดูกสูงสุด 4 ค่าต่อจุดยอด',
      '每个顶点最多支持 4 个骨骼权重。',
      '各頂点のボーンウェイトは 4 つまでです。',
      '정점당 본 가중치는 최대 4개까지 지원합니다.',
    ],
  ],
  [
    'Blocked external resource',
    [
      'บล็อกการโหลดทรัพยากรภายนอกแล้ว',
      '已阻止加载外部资源。',
      '外部リソースの読み込みをブロックしました。',
      '외부 리소스 로드를 차단했습니다.',
    ],
  ],
  [
    'Convert lines, points or instancing to meshes',
    [
      'แปลงเส้น จุด หรืออินสแตนซ์ให้เป็นเมชสามเหลี่ยมก่อน',
      '请先将线、点或实例转换为三角网格。',
      '線、点、インスタンスを三角形メッシュに変換してください。',
      '선, 점 또는 인스턴스를 삼각형 메시로 변환하세요.',
    ],
  ],
  [
    'Invalid triangles',
    [
      'ข้อมูลสามเหลี่ยมไม่ถูกต้อง',
      '三角形数据无效。',
      '三角形のデータが無効です。',
      '삼각형 데이터가 잘못되었습니다.',
    ],
  ],
  [
    'No mesh in the default scene',
    [
      'ไม่พบเมชในฉากหลัก',
      '默认场景中没有网格。',
      '既定のシーンにメッシュがありません。',
      '기본 장면에 메시가 없습니다.',
    ],
  ],
  [
    'Too many parts',
    [
      'เกิน 2,000 ชิ้น ลองเพิ่มระยะเชื่อมรอยต่อ',
      '超过 2,000 个部件。请尝试增大接缝容差。',
      'パーツが 2,000 個を超えています。継ぎ目の許容誤差を大きくしてください。',
      '파츠가 2,000개를 초과합니다. 이음새 허용 오차를 늘려 보세요.',
      'More than 2,000 parts. Try increasing the seam tolerance.',
    ],
  ],
  ['Cancelled', ['ยกเลิกแล้ว', '已取消', 'キャンセルしました', '취소됨']],
  [
    'Select a part',
    ['กรุณาเลือกชิ้นส่วน', '请选择部件。', 'パーツを選択してください。', '파츠를 선택하세요.'],
  ],
  [
    'Cut edges are not capped.',
    [
      'พบขอบเปิดตามแนวตัด ยังไม่ได้เติมผิวปิด',
      '切口边缘未封闭。',
      '切り口の面は開いたままです。',
      '절단면이 막혀 있지 않습니다.',
    ],
  ],
  [
    'Shared atlas retained in full.',
    [
      'เก็บภาพพื้นผิวที่ใช้ร่วมกันไว้ทั้งภาพ',
      '已完整保留共享的纹理图集。',
      '共有テクスチャアトラス全体を保持しました。',
      '공유 텍스처 아틀라스를 전체 크기로 유지했습니다.',
    ],
  ],
  [
    'Missing vertex attribute data',
    [
      'ข้อมูลคุณสมบัติจุดยอดไม่ครบ',
      '缺少顶点属性数据。',
      '頂点属性のデータが不足しています。',
      '정점 속성 데이터가 누락되었습니다.',
    ],
  ],
  [
    'Select at least one triangle',
    [
      'เลือกอย่างน้อยหนึ่งสามเหลี่ยม',
      '请至少选择一个三角形。',
      '三角形を 1 つ以上選択してください。',
      '삼각형을 하나 이상 선택하세요.',
    ],
  ],
  [
    'Invalid or duplicate triangle in selection',
    [
      'พบสามเหลี่ยมที่ไม่ถูกต้องหรือซ้ำกันในพื้นที่เลือก',
      '选区中有无效或重复的三角形。',
      '選択範囲に無効または重複する三角形があります。',
      '선택 영역에 잘못되거나 중복된 삼각형이 있습니다.',
    ],
  ],
  [
    'Triangle refers to missing vertex',
    [
      'สามเหลี่ยมอ้างถึงจุดยอดที่ไม่มีอยู่',
      '三角形引用了不存在的顶点。',
      '三角形が存在しない頂点を参照しています。',
      '삼각형이 존재하지 않는 정점을 참조합니다.',
    ],
  ],
  [
    'This skin requires Keep Rig',
    [
      'สกินนี้ต้องเปิดตัวเลือกเก็บโครงกระดูก',
      '此蒙皮需要启用保留骨架。',
      'このスキンでは「リグを保持」を有効にしてください。',
      '이 스킨에는 리그 유지 옵션이 필요합니다.',
    ],
  ],
  [
    'Missing joint in skeleton',
    [
      'โครงกระดูกมีข้อต่อไม่ครบ',
      '骨架中缺少关节。',
      'スケルトンに必要なジョイントがありません。',
      '스켈레톤에 필요한 관절이 없습니다.',
    ],
  ],
  [
    'A mesh or joint is outside the source scene',
    [
      'มีเมชหรือข้อต่ออยู่นอกฉากต้นฉบับ',
      '网格或关节位于原始场景之外。',
      '元のシーンに含まれないメッシュまたはジョイントがあります。',
      '원본 장면 밖에 있는 메시 또는 관절이 있습니다.',
    ],
  ],
  [
    'Expand instanced geometry before extraction',
    [
      'แปลงอินสแตนซ์ให้เป็นเมชแยกก่อนแยกชิ้นส่วน',
      '提取前请先将实例转换为独立网格。',
      '抽出前にインスタンスを個別のメッシュに変換してください。',
      '추출하기 전에 인스턴스를 개별 메시로 변환하세요.',
    ],
  ],
  [
    'No animation tracks target this part.',
    [
      'ไม่มีแทร็กแอนิเมชันสำหรับชิ้นส่วนนี้',
      '没有作用于该部件的动画轨道。',
      'このパーツを対象とするアニメーショントラックはありません。',
      '이 파츠에 적용되는 애니메이션 트랙이 없습니다.',
    ],
  ],
  [
    'Kept original pivot for skinned mesh.',
    [
      'ใช้จุดหมุนเดิมสำหรับเมชที่ผูกกับโครงกระดูก',
      '已保留蒙皮网格原有的轴心。',
      'スキン付きメッシュの元のピボットを保持しました。',
      '스킨이 적용된 메시의 원래 피벗을 유지했습니다.',
    ],
  ],
  [
    'Choose a grip point first',
    [
      'เลือกจุดจับบนโมเดลก่อน',
      '请先在模型上选择握持点。',
      '先にモデル上でグリップ位置を指定してください。',
      '먼저 모델에서 그립 위치를 선택하세요.',
    ],
  ],
  [
    'Expected binary GLB output',
    [
      'ไม่สามารถสร้างไฟล์ GLB แบบไบนารีได้',
      '无法生成二进制 GLB 文件。',
      'バイナリ形式の GLB を生成できませんでした。',
      '바이너리 GLB 파일을 생성할 수 없습니다.',
    ],
  ],
  [
    'GLB verification failed: geometry, skin, animation or texture mismatch',
    [
      'ไฟล์ GLB ไม่ผ่านการตรวจสอบ รูปทรง สกิน แอนิเมชัน หรือพื้นผิวไม่ตรงกับต้นฉบับ',
      'GLB 验证失败。几何体、蒙皮、动画或纹理与原始数据不一致。',
      'GLB の検証に失敗しました。形状、スキン、アニメーション、テクスチャのいずれかが元のデータと異なります。',
      'GLB 검증에 실패했습니다. 형상, 스킨, 애니메이션 또는 텍스처가 원본과 다릅니다.',
    ],
  ],
  [
    'GLB verification failed: part position changed',
    [
      'ไฟล์ GLB ไม่ผ่านการตรวจสอบ ตำแหน่งชิ้นส่วนเปลี่ยนไป',
      'GLB 验证失败。部件位置发生了变化。',
      'GLB の検証に失敗しました。パーツの位置が変わっています。',
      'GLB 검증에 실패했습니다. 파츠 위치가 변경되었습니다.',
    ],
  ],
  [
    'Only triangle meshes can be separated',
    [
      'แยกได้เฉพาะเมชสามเหลี่ยม',
      '只能分离三角网格。',
      '分割できるのは三角形メッシュのみです。',
      '삼각형 메시만 분리할 수 있습니다.',
    ],
  ],
  [
    'Mesh index outside position buffer',
    [
      'ดัชนีเมชเกินขอบเขตข้อมูลตำแหน่งจุดยอด',
      '网格索引超出顶点位置缓冲区范围。',
      'メッシュのインデックスが頂点位置バッファの範囲外です。',
      '메시 인덱스가 정점 위치 버퍼 범위를 벗어났습니다.',
    ],
  ],
  [
    'Mesh has no positions',
    [
      'เมชไม่มีข้อมูลตำแหน่งจุดยอด',
      '网格缺少顶点位置数据。',
      'メッシュに頂点位置のデータがありません。',
      '메시에 정점 위치 데이터가 없습니다.',
    ],
  ],
  [
    'WebGL 2 required',
    [
      'เปิด WebGL 2 ไม่ได้ ลองเปิดไฟล์ใน Chrome หรือ Edge ที่เปิดการเร่งกราฟิก',
      '无法启动 WebGL 2。请在 Chrome 或 Edge 中开启图形加速后重试。',
      'WebGL 2 を起動できません。Chrome または Edge でグラフィック アクセラレーションを有効にしてお試しください。',
      'WebGL 2를 시작할 수 없습니다. Chrome 또는 Edge에서 그래픽 가속을 켜고 다시 시도하세요.',
      'WebGL 2 is required. Try Chrome or Edge with graphics acceleration enabled.',
    ],
  ],
  [
    'Please select a .glb file',
    [
      'กรุณาเลือกไฟล์ .glb',
      '请选择 .glb 文件。',
      '.glb ファイルを選択してください。',
      '.glb 파일을 선택하세요.',
    ],
  ],
  [
    'Only the default scene is included.',
    [
      'แสดงและส่งออกเฉพาะฉากหลักของไฟล์นี้',
      '仅包含默认场景。',
      '既定のシーンのみが対象です。',
      '기본 장면만 포함됩니다.',
    ],
  ],
])

const prefixes = new Map<string, Message>([
  [
    'Unsupported required extensions: ',
    [
      'ไม่รองรับส่วนขยายที่จำเป็น • ',
      '不支持所需扩展：',
      '未対応の必須拡張機能：',
      '지원하지 않는 필수 확장 기능: ',
    ],
  ],
  [
    'Unsupported morph channel: ',
    [
      'ไม่รองรับช่องข้อมูลมอร์ฟ • ',
      '不支持的变形通道：',
      '未対応のモーフチャンネル：',
      '지원하지 않는 모프 채널: ',
    ],
  ],
  ['Missing joint: ', ['ไม่พบข้อต่อ • ', '缺少关节：', '見つからないジョイント：', '누락된 관절: ']],
])

export function localizeError(s: string, lang: string): string {
  const code = lang.toLowerCase().split(/[-_]/)[0]
  const slot = ['th', 'zh', 'ja', 'ko'].indexOf(code)
  const translate = (row: Message, en: string) => (slot < 0 ? (row[4] ?? en) : row[slot])
  // A part name may itself contain the delimiter. Only translate recognized tails.
  let start = 0
  while (true) {
    const raw = s.slice(start).replace(/^Error: /, '')
    const key = raw.replace(/^[^—\n]*[\u0E00-\u0E7F][^—\n]*? \/ /, '')
    const lead = s.slice(0, start)
    const exact = messages.get(key)
    if (exact) return lead + translate(exact, key)
    for (const [prefix, row] of prefixes) {
      if (key.startsWith(prefix)) return lead + translate(row, prefix) + key.slice(prefix.length)
    }
    const next = s.indexOf(' — ', start)
    if (next < 0) break
    start = next + 3
  }
  // Unknown errors from the browser, Three.js or a decoder are diagnostic data.
  return s
}
