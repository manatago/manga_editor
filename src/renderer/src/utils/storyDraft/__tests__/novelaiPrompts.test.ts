import { describe, it, expect } from 'vitest'
import { buildDraftSchema, buildDraftSystem, normalizeDraft } from '../draft'
import { aspectForPanel, buildPagesFromDraft, novelaiConfigFromDraft } from '../buildPages'
import type { ReferenceCharacter } from '../../../store/types'

const chars: ReferenceCharacter[] = [
    { id: 'c1', name: 'フリーレン', positivePrompt: 'frieren', negativePrompt: '', images: [] },
    { id: 'c2', name: 'フェルン', positivePrompt: 'fern (sousou no frieren)', negativePrompt: '', images: [] }
]
const panelItem = (schema: unknown) => (schema as any).properties.pages.items.properties.panels.items

describe('AI ラフ案の NovelAI 用プロンプト', () => {
    it('オフのときは型にも依頼文にも出ない（今までどおり）', () => {
        expect(panelItem(buildDraftSchema()).properties.novelai).toBeUndefined()
        expect(buildDraftSystem()).not.toContain('NovelAI 用のプロンプト')
    })

    it('オンのときは型に novelai が必須で入り、依頼文に書き方が入る', () => {
        const item = panelItem(buildDraftSchema([], { novelai: true }))
        expect(item.required).toContain('novelai')
        expect(item.properties.novelai.properties.characters.items.required).toEqual(['name', 'action'])
        expect(buildDraftSystem([], { novelai: true })).toContain('NovelAI 用のプロンプト（novelai）')
    })

    it('返答の novelai を取り出す（空白を詰め、名前の無い人物は捨てる）', () => {
        const pages = normalizeDraft({
            pages: [
                {
                    layout: { split: 'rows', bands: [{ size: 100, cells: [1], tilt: 0, cellTilt: 0 }] },
                    backdrop: { area: 'none', scene: '' },
                    panels: [
                        {
                            scene: 's',
                            protrude: [],
                            lines: [],
                            novelai: {
                                situation: ' cowboy shot,\n 2girls ',
                                characters: [
                                    { name: 'フリーレン', action: 'sitting' },
                                    { name: '', action: 'x' }
                                ]
                            }
                        }
                    ]
                }
            ]
        })
        expect(pages[0].panels[0].novelai).toEqual({
            situation: 'cowboy shot, 2girls',
            characters: [{ name: 'フリーレン', action: 'sitting' }]
        })
    })

    it('登録キャラは選んだ状態＋しぐさ、未登録は場面の後ろへ。並びは左から右のまま', () => {
        const cfg = novelaiConfigFromDraft(
            {
                situation: 'cowboy shot, 3girls, indoors',
                characters: [
                    { name: 'フェルン', action: 'arms crossed, annoyed' },
                    { name: 'hatsune miku', action: 'waving' },
                    { name: 'フリーレン', action: '' }
                ]
            },
            chars,
            { width: 400, height: 600 }
        )
        expect(cfg.characterRefIds).toEqual(['c2', 'c1'])
        expect(cfg.characterActions).toEqual({ c2: 'arms crossed, annoyed' })
        expect(cfg.situationPrompt).toBe('cowboy shot, 3girls, indoors, hatsune miku, waving')
        expect(cfg.aspect).toBe('portrait')
    })

    it('コマの縦横比から画像サイズを選ぶ', () => {
        expect(aspectForPanel(1000, 300)).toBe('wide')
        expect(aspectForPanel(800, 500)).toBe('landscape')
        expect(aspectForPanel(500, 500)).toBe('square')
        expect(aspectForPanel(500, 800)).toBe('portrait')
        expect(aspectForPanel(200, 800)).toBe('tall')
    })

    it('ページを作るとき、コマの NovelAI 生成の入力に入る', () => {
        const [page] = buildPagesFromDraft(
            [
                {
                    rects: [{ x: 0, y: 0, w: 1, h: 1 }],
                    panels: [{ scene: 's', lines: [], novelai: { situation: 'no humans, sky', characters: [] } }]
                }
            ],
            { referenceCharacters: chars }
        )
        expect(page.panels[0].novelai?.situationPrompt).toBe('no humans, sky')
        expect(page.panels[0].novelai?.characterRefIds).toBeUndefined()
    })
})
