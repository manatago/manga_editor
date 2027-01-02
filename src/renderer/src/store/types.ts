export type PanelType = 'rect' | 'slanted' | 'trapezoid-h' | 'trapezoid-v' | 'pentagon' | 'hexagon' | 'circle'

export type MosaicType = 'pixel-12' | 'frosted' | 'white-blur' | 'bars' | 'none'

export interface MosaicRegion {
    id: string
    x: number
    y: number
    width: number
    height: number
    type: MosaicType
    /** 矩形自体の回転角（度）。つまみで回転・リサイズできる。既定 0 */
    rotation?: number
    /** 棒線モザイク(type='bars')の色。既定 'white' */
    barColor?: 'white' | 'black'
    /** 棒線モザイク(type='bars')の回転角（度）。既定 0 */
    barAngle?: number
    /** 棒線モザイク(type='bars')の棒の太さ（論理px）。既定 4 */
    barWidth?: number
    /** @deprecated 廃止。モザイクの秘匿性担保のため常に不透明で描画する。旧データの読み込み互換のためだけに型を残す。 */
    barOpacity?: number
}

export type FadeDirection =
    | 'none'
    | 'top'
    | 'bottom'
    | 'left'
    | 'right'
    | 'top-left'
    | 'top-right'
    | 'bottom-left'
    | 'bottom-right'

export type GradientType = 'none' | 'linear' | 'radial'

/** ページ／コマの背景トーン・画像のフィット */
export type PageBackgroundImageFit = 'tile' | 'stretch'

/** 同じ内容を、画像生成の系統ごとの書き方で持つ */
export interface PromptPair {
    /** imgcreate 用（Illustrious / NoobAI 系のタグ。キャラ LoRA 前提） */
    imgcreate: string
    /** NovelAI 用 */
    novelai: string
}

export interface PanelImagePrompts {
    /** コマ全体を 1 枚で作るプロンプト（基本はこれを使う。古いデータには無い） */
    whole?: PromptPair
    /** 背景だけ */
    background: PromptPair
    /** 合成用の人物ごと（触れ合っている人物は「A＋B」でまとめる） */
    characters: (PromptPair & { name: string })[]
}

export interface Panel {
    id: string
    type: PanelType
    x: number
    y: number
    width: number
    height: number
    rotation?: number
    strokeWidth: number
    strokeColor: string
    slant: number
    offsetB: number
    offsetC: number
    offsetD: number
    imagePath?: string
    imageX?: number
    imageY?: number
    imageScale?: number
    imageRotation?: number
    fadeDirection?: FadeDirection
    fadeDirections?: FadeDirection[]
    hasFocusLines?: boolean
    focusCenterX?: number
    focusCenterY?: number
    focusDensity?: number
    focusWidth?: number
    isAdjustingFocus?: boolean
    focusRadius?: number
    fadeStrength?: number
    isGrayscale?: boolean
    /** グレースケール時の明るさ調整（Konva Brighten。-0.5 ほど暗く、+0.5 ほど明るく） */
    grayscaleBrightness?: number
    /** コマ主画像の明るさ（Konva Brighten。-1..+1、既定0）。グレースケール非依存で常時適用 */
    imageBrightness?: number
    /** コマ主画像のコントラスト（Konva Contrast。-100..+100、既定0） */
    imageContrast?: number
    /** コマ主画像の彩度（Konva HSV saturation。-2..+2、既定0＝変化なし。グレースケール時は無効） */
    imageSaturation?: number
    imageFlipX?: boolean
    /** 人物画像をコマ枠の外へはみ出させる（背景は枠内クリップのまま、切り抜き人物だけ枠上に再描画）。 */
    imageProtrude?: boolean
    /** このコマの画像を作るためのプロンプト（AI が絵のメモから作る。人物と背景は別々） */
    imagePrompts?: PanelImagePrompts
    /** AI のラフ案が、ほかのコマの後ろに敷く背景として作ったコマ（時間の経過・場面転換用）。値は敷いた場所 */
    backdrop?: 'top' | 'bottom' | 'full'
    /** AI のラフ案が「このコマは人物をはみ出させる」とした辺（予定の印。絵のメモと一緒に表示するだけ） */
    protrudePlan?: ('top' | 'right' | 'bottom' | 'left')[]
    /** はみ出し用の人物切り抜き（背景透過）。imagePath は元画像のまま枠内に残す。未設定時は imagePath で代用。 */
    protrudeImagePath?: string
    /** はみ出し時、コマ内に残る背景（元画像）の不透明度 0..1（既定 1）。下げると背景が薄くなる。 */
    protrudeBgOpacity?: number
    /** はみ出し時、コマ内に残る背景（元画像）のぼかし半径（既定 0）。 */
    protrudeBgBlur?: number
    /**
     * 人物と背景を自動で切り分けたコマ（.ora 以外）。切り抜きは protrudeImagePath に入る。
     * ON の間は、コマの中でも「背景 → 間のトーン・エフェクト → 人物」の順に重ねて描く
     * （はみ出しが OFF でも、背景だけ薄める／ぼかす／トーンに置き換えるが効く）。
     */
    imageMatte?: boolean
    /** 自動切り分けで作った人物の形（白 = 人物の PNG）。縁の調整をやり直すときの元になる */
    matteMaskPath?: string
    /** 人物の縁を内側へ削る量（元画像のピクセル、既定 1）。白地の上で縁のもやを出にくくする */
    matteShrink?: number
    /** 元の背景を隠す（背景をトーンに置き換える用。人物の後ろにはコマの背景色・背景トーンだけが出る） */
    matteHideBg?: boolean
    /** はみ出してよいコマの辺（未設定は全部の辺）。「頭は上を突き破るが、下で切れた胴体は枠で切る」用 */
    protrudeEdges?: { top?: boolean; right?: boolean; bottom?: boolean; left?: boolean }
    /**
     * はみ出し用の絵をコマの外にだけ描く（コマの中は imagePath に任せる）。gousei の .ora から読んだコマで使う:
     * 前面トーンなど人物の上に重なるものが、コマの中で人物に隠されないように
     */
    protrudeOutsideOnly?: boolean
    /** gousei のシーン（.ora）から作ったコマなら、その .ora の絶対パス（読み直し用） */
    oraSourcePath?: string
    /**
     * 「漫画の絵にする」が ON か。ON の間は描画で imagePath の代わりに mangaImagePath を使う（元画像は非破壊で残す）。
     * もう一度押すと OFF（焼いた mangaImagePath は再利用のため残す）。Shift＋コマ選択のメニューから切替。
     */
    isManga?: boolean
    /** 漫画化した主画像（assets/manga/<panelId>_main.png）。isManga の間だけ描画に使う。 */
    mangaImagePath?: string
    /** .ora コマ用: 漫画化した人物切り抜き（assets/manga/<panelId>_people.png）。はみ出し描画に使う。 */
    mangaProtrudePath?: string
    /** 漫画化を焼いた時刻（同じファイル名に上書きするため、画像URLのキャッシュ破棄に使う）。 */
    mangaStamp?: number
    /** 漫画化の強さ（弱/中/強）。ON の間に適用したレベル。'finish' は「仕上げをそろえる」で焼いたもの。 */
    mangaLevel?: 'weak' | 'mid' | 'strong' | 'finish'
    /** 漫画化・仕上げを背景だけにかける（人物は元の絵を白黒にしてそのまま残す）。登場シーンなど人物を立たせたいコマ用 */
    mangaBgOnly?: boolean
    /** 「仕上げをそろえる」をどの設定・拡大率でかけたかの目印（変わっていたらかけ直しが要る） */
    finishKey?: string
    /** 個別に仕上げを決めたコマ。「このページにかける」「作品全体にかける」「外す」の対象から外す */
    finishLocked?: boolean
    /** 仕上げ用に自動で作った人物の形（マスク画像）。人物が大きいコマの背景を薄くするのに使う */
    finishMaskPath?: string
    /** 焼いた漫画の絵が、元の画像の何倍の大きさか（「仕上げをそろえる」は書き出しの大きさで焼く。無ければ 1） */
    mangaScale?: number
    backgroundColor?: string
    backgroundOpacity?: number
    bgGradientType?: GradientType
    bgGradientStartColor?: string
    bgGradientEndColor?: string
    bgGradientRotation?: number
    blurRadius?: number
    hasRainEffect?: boolean
    rainDensity?: number
    rainOpacity?: number
    /** 集中線・雨・スピード線・シャボン玉などのエフェクトを、人物画像の背面
        （背景と人物の間）に描画する。人物が切り抜き（背景透過）の時に効果的。 */
    effectsBehindImage?: boolean
    /** スピード線（流線）エフェクト */
    hasSpeedLines?: boolean
    speedLineDensity?: number
    speedLineOpacity?: number
    speedLineDirection?: 'horizontal' | 'vertical'
    /** シャボン玉エフェクト */
    hasBubbleEffect?: boolean
    bubbleEffectDensity?: number
    bubbleEffectOpacity?: number
    /** キラキラ エフェクト（十字の光を大小ちらす） */
    hasSparkleEffect?: boolean
    sparkleCount?: number
    /** 大きさの倍率（既定 1） */
    sparkleSize?: number
    sparkleOpacity?: number
    /** 光の色（既定は白。白は細い縁取りつき） */
    sparkleColor?: 'white' | 'black'
    /** 配置を決める乱数シード（変えると配置が変わる） */
    sparkleSeed?: number
    /** コマの外（まわり）まで散らす。「コマからはみ出す」で辺を絞っていれば、その辺の外だけ */
    sparkleProtrude?: boolean
    /** 点描（砂目）サークル エフェクト */
    hasDotCircles?: boolean
    dotCircleCount?: number
    dotCircleOpacity?: number
    /** 円の大きさ・位置を決める乱数シード（変えると配置が変わる） */
    dotCircleSeed?: number
    /** 円の大きさ倍率（既定 0.5。大きいほど円が大きい） */
    dotCircleSize?: number
    /** 点の密度倍率（既定 1。上げるほど点が細かく多くなり滑らかになる） */
    dotCircleDensity?: number
    /** 点の色（既定 black）。黒〜白の5段階。white/淡色は濃い背景・トーン上で使う */
    dotCircleColor?: 'black' | 'dark-gray' | 'gray' | 'light-gray' | 'white'
    /** コマの縁にかかった円を、コマの外まで続けて描く。「コマからはみ出す」で辺を絞っていれば、その辺の外だけ */
    dotCircleProtrude?: boolean
    /** 砂嵐（ノイズ）エフェクト */
    hasSandStorm?: boolean
    sandStormDensity?: number
    sandStormOpacity?: number
    /** ドヨーン（憂鬱）エフェクト。上端から垂れる細い縦線 */
    hasGloomLines?: boolean
    gloomLineDensity?: number
    gloomLineOpacity?: number
    /** 縦線が垂れ下がる長さ（コマ高さに対する割合、既定 0.6） */
    gloomLineLength?: number
    /** コマ内の人物画像の下に重ねるトーン／画像（ページ背景とは独立） */
    backgroundImagePath?: string
    backgroundImageOpacity?: number
    backgroundImageFit?: PageBackgroundImageFit
    backgroundImageScale?: number
    backgroundImageRotation?: number
    backgroundImageBlur?: number
    backgroundImageOffsetX?: number
    backgroundImageOffsetY?: number
    backgroundImageFadeDirections?: FadeDirection[]
    backgroundImageFadeStrength?: number
    /** コマ内の人物画像の前面に重ねるトーン */
    fgTonePath?: string
    fgToneOpacity?: number
    fgToneScale?: number
    fgToneRotation?: number
    fgToneBlur?: number
    fgToneOffsetX?: number
    fgToneOffsetY?: number
    fgToneFadeDirections?: FadeDirection[]
    fgToneFadeStrength?: number
    /** 「コマからはみ出す」のとき、このトーンもコマの外（絵のある範囲）まで出す */
    fgToneProtrude?: boolean
    /** 背景と人物の間に重ねるトーン（人物を切り分けたコマ／人物が背景透過の画像のときに使う） */
    midTonePath?: string
    midToneOpacity?: number
    midToneScale?: number
    midToneRotation?: number
    midToneBlur?: number
    midToneOffsetX?: number
    midToneOffsetY?: number
    midToneFadeDirections?: FadeDirection[]
    midToneFadeStrength?: number
    /** 「コマからはみ出す」のとき、このトーンもコマの外（絵のある範囲）まで出す */
    midToneProtrude?: boolean
    /** NovelAI 生成用の入力保存（コマ単位） */
    novelai?: NovelAIPanelConfig
    /** このコマに描く内容のメモ（構図・人物・表情・背景）。台本モードで編集し、作画の指示に使う */
    sceneNote?: string
    /** 構造化台本から生成されたコマの逆リンク用キー（第2弾の台本連動で使う） */
    scriptPanelKey?: string
}

export type NovelAIAspect = 'portrait' | 'square' | 'landscape' | 'wide' | 'tall'
export type PreciseRefType = 'character' | 'style' | 'character&style'
export type PreciseRefSource = 'character-image' | 'composite'

export interface PreciseReferenceEntry {
    source: PreciseRefSource
    /** character-image: `${charId}/${imageId}` 形式 / composite: 相対パス（assets/composites/...） */
    id: string
    strength: number
    fidelity: number
    type: PreciseRefType
}

export interface NovelAIPanelConfig {
    situationPrompt?: string
    supplementaryPrompt?: string
    negativeOverride?: string
    aspect?: NovelAIAspect
    /** 参照キャラクター ID（最大 6、order-based で左→右に並ぶ） */
    characterRefIds?: string[]
    /**
     * このコマでのキャラごとのしぐさ・表情（英語のタグ。キーは参照キャラ ID）。
     * 生成時にそのキャラの登録プロンプトの後ろへ足す。AI ラフ案（NovelAI 用プロンプトを作る作品）が入れる
     */
    characterActions?: Record<string, string>
    /** 精密参照（最大 2 件） */
    preciseRefs?: PreciseReferenceEntry[]
    /** 直近使用したシード（再現用。空なら毎回ランダム） */
    lastSeed?: number
    /** このコマで生成した画像の履歴（新しいものが末尾） */
    history?: NovelAIHistoryEntry[]
}

/** コマごとの NovelAI 生成履歴エントリ。実ファイルは assets/images/novelai/<panelId>/ に保存される */
export interface NovelAIHistoryEntry {
    /** assets/images/novelai/<panelId>/<timestamp>_<seed>.png */
    relativePath: string
    seed: number
    /** 生成時の UNIX ms */
    createdAt: number
    /** 生成時のプロンプト（後追い確認用） */
    situationPrompt?: string
    supplementaryPrompt?: string
    aspect?: NovelAIAspect
    width?: number
    height?: number
    /** 外部から取り込んだ画像（NovelAI 生成ではない）。seed は持たない。 */
    imported?: boolean
}

/** アプリ全体（userData）に登録したカスタムスクリーントーン。custom-tone://{id} で参照 */
export interface CustomToneEntry {
    id: string
    name: string
}

export type BubbleType = 'rounded' | 'jagged' | 'rect' | 'flash' | 'shout' | 'square-jagged' | 'megaphone' | 'rect-double'

export interface Bubble {
    id: string
    type: BubbleType
    x: number
    y: number
    width: number
    height: number
    text: string
    fontSize: number
    fontFamily: string
    lineHeight: number
    letterSpacing: number
    textStrokeColor?: string
    textStrokeWidth?: number
    textWeightLevel?: 0 | 1 | 2
    textRoughness?: number
    fontColor: string
    fontWeight: string
    isVertical: boolean
    backgroundColor: string
    backgroundOpacity: number
    borderColor: string
    borderWidth: number
    opacity: number
    textOffsetX: number
    textOffsetY: number
    deformation: number
    tailX?: number
    tailY?: number
    tailControlX?: number
    tailControlY?: number
    tailWidth?: number
    spikeCount?: number
    flashLength?: number
    /** flash（ウニ）背景の不透明で塗る半径（endRadius に対する 0..1）。ここから外へ透明にフェード。既定 0.55 */
    flashFillRadius?: number
    narrowRatio?: number
    tailType?: 'point' | 'thought'
    isClipped: boolean
    panelId?: string
    /** この吹き出しの元になった台本の行キー（第2弾の台本連動で使う） */
    scriptLineId?: string
    /** 台本の話者名（キャンバス→台本 書き戻しで話者を復元するため生成時に保存） */
    scriptSpeaker?: string
    /** 台本注釈: このセリフの宛先（誰/何に向けて言っているか）。翻訳精度向上のための任意メモ */
    scriptAddressee?: string
    /** 台本注釈: 言い回し・ニュアンスの補足（翻訳時の判断材料）。任意メモ */
    scriptNote?: string
    rotation: number
    /** undefined / 'off' は従来通り手動。'shrink-font' は枠を保ったまま文字を縮める。
     *  'expand-bubble' は文字サイズを保ったまま枠を広げる。MVP は横書き矩形系のみ対応 */
    autoFitMode?: 'off' | 'shrink-font' | 'expand-bubble'
}

export interface Material {
    id: string
    imagePath: string
    x: number
    y: number
    width: number
    height: number
    rotation: number
    opacity: number
    isClipped: boolean
    panelId?: string
    isGrayscale?: boolean
    /** グレースケール時の明るさ調整（Konva Brighten。-1 で真っ黒、+1 で真っ白、既定0） */
    grayscaleBrightness?: number
    whiteAlphaThreshold?: number
    /** 縁取り（アウトライン）を描くか。透過PNG（文字画像など）の輪郭に沿って色を付ける。 */
    outlineEnabled?: boolean
    /** 縁取りの色（CSS色、既定 '#ffffff'） */
    outlineColor?: string
    /** 縁取りの太さ（論理px、既定 4） */
    outlineWidth?: number
    /** モザイクより前面（上）に描画する。D&D で追加した素材は既定で true。 */
    aboveMosaic?: boolean
}

export interface Page {
    id: string
    name: string
    pageWidth?: number
    pageHeight?: number
    gridEnabled?: boolean
    gridSize?: number
    panels: Panel[]
    bubbles: Bubble[]
    materials: Material[]
    mosaics?: MosaicRegion[]
    backgroundColor?: string
    backgroundOpacity?: number
    bgGradientType?: GradientType
    bgGradientStartColor?: string
    bgGradientEndColor?: string
    bgGradientRotation?: number
    /** スクリーントーン or ライブラリ画像。`builtin://` で内蔵 */
    backgroundImagePath?: string
    /** トーン・画像を重ねる不透明度（0〜1） */
    backgroundImageOpacity?: number
    /** 未指定時: 内蔵は tile、assets は stretch */
    backgroundImageFit?: PageBackgroundImageFit
    /** アーカイブ（保管）に移動した日時（ms）。保管一覧の表示用 */
    archivedAt?: number
    /** このページに適用したコマ割りレイアウト名（構造化エディタで保持） */
    layoutName?: string
    /** 所属する章の id（未設定＝章なし） */
    chapterId?: string
    /** このページだけを AI に作り直させるときの修正の指示（次に直すときのために残す） */
    revisionNote?: string
}

/** 章を誰が書くか。self=作者が自分で書く / ai=AIラフ案に任せる */
export type ChapterWriter = 'self' | 'ai'

/**
 * 章。ページは pages に 1 本の並びで持ち、章は「どのページがどの章か」と
 * AIラフ案を作り直すための依頼内容（内容・ページ割り）を持つ。
 */
export interface Chapter {
    id: string
    name: string
    writer: ChapterWriter
    /** 章の内容（AI への依頼文。自分で書く章では、他の章を作るときの参考になるあらすじ） */
    story: string
    /** AI に作らせるページ数 */
    pageCount: number
    /** 直近のページ割り（1 要素＝1 ページ） */
    outline: { summary: string }[]
    /** 作り直すときの修正の指示 */
    revisionNote: string
    /** 作ったあとの AI による見直しを省く（既定は見直しあり） */
    skipReview?: boolean
}

export interface PageTemplate {
    id: string
    name: string
    panels: Omit<Panel, 'id'>[]
}

/** 参照用キャラクターに紐づく画像（プロジェクト内相対パス） */
export interface ReferenceCharacterImage {
    id: string
    /** 例: assets/reference/characters/{characterId}/xxx.png */
    relativePath: string
    addedAt: string
}

export type CharacterGender = 'male' | 'female' | 'other'

/** AI 参照・整理用のキャラクター単位メタデータ */
export interface ReferenceCharacter {
    id: string
    name: string
    positivePrompt: string
    negativePrompt: string
    images: ReferenceCharacterImage[]
    /** 性別（台本生成時の既定フォント推定に使う） */
    gender?: CharacterGender
    /** このキャラのセリフに使う既定フォント（未設定なら gender から推定） */
    defaultFontFamily?: string
}

/** 背景ライブラリに登録した自作画像 */
export interface BackgroundLibraryImage {
    id: string
    name: string
    /** assets/reference/backgrounds/... */
    relativePath: string
    addedAt: string
}

/**
 * 作品の種類。'mono' は白黒漫画（仕上げ・トーンを使う。今までの作品はすべてこれ）、
 * 'color' はカラー作品（仕上げ・トーンなど白黒向けの道具を隠す）。画面に出す道具を切り替えるだけで、絵のデータは変えない。
 */
export type ProjectKind = 'mono' | 'color'

export interface MangaProjectData {
    pages: Page[]
    /** 作品の種類。無ければ白黒（'mono' のときは書き出さない。既存の manga.json を変えないため） */
    projectKind?: ProjectKind
    /**
     * AI ラフ案でコマごとの NovelAI 用プロンプトも作る（二次創作向け。NovelAI が知っているキャラ名で描く）。
     * 無ければ作らない（false のときは書き出さない）
     */
    novelaiPrompts?: boolean
    /** 削除せず保管したページ（完全削除の代わり。いつでも復元できる） */
    archivedPages?: Page[]
    /** @deprecated 「最後に見ていたページ」は端末ローカル(localStorage)に保持。manga.json には保存しない（同期のノイズ防止）。旧データ読込の後方互換のため任意で残す */
    lastPageId?: string | null
    /** 漫画ページ以外の参照キャラ管理（manga.json に保存） */
    referenceCharacters?: ReferenceCharacter[]
    /** 背景用に登録した自作画像一覧 */
    backgroundLibrary?: BackgroundLibraryImage[]
    /** 作品全体の原稿メモ */
    manuscript?: string
    /** 章の一覧（並び順どおり） */
    chapters?: Chapter[]
}
