/**
 * 人物と背景の切り分け（BiRefNet）を動かす別プロセス。
 * 推論は 1 枚 10 秒ほど同期的に止まるので、メインプロセスでは動かさない（画面が固まる）。
 * main からは utilityProcess.fork で起動し、メッセージで 1024×1024 の RGBA を受け取ってマスクを返す。
 */
import * as ort from 'onnxruntime-node'
import { rgbaToInput, outputToMask, MATTE_SIZE } from './matteCore'

interface MatteRequest {
    id: number
    modelPath: string
    rgba: Uint8Array
}

let session: ort.InferenceSession | null = null
let sessionPath = ''

async function getSession(modelPath: string): Promise<ort.InferenceSession> {
    if (session && sessionPath === modelPath) return session
    // メモリのまとめ確保（アリーナ）は切る。Electron のメモリ確保は巨大な 1 回の確保で落ちるため
    // （入れたままだと推論の途中でプロセスごと異常終了する）。速度は変わらない
    session = await ort.InferenceSession.create(modelPath, {
        executionProviders: ['cpu'],
        enableCpuMemArena: false,
        enableMemPattern: false
    })
    sessionPath = modelPath
    return session
}

process.parentPort.on('message', async (e) => {
    const req = e.data as MatteRequest
    try {
        const s = await getSession(req.modelPath)
        const input = new ort.Tensor('float32', rgbaToInput(req.rgba), [1, 3, MATTE_SIZE, MATTE_SIZE])
        const out = await s.run({ [s.inputNames[0]]: input })
        const mask = outputToMask(out[s.outputNames[0]].data as Float32Array)
        process.parentPort.postMessage({ id: req.id, mask })
    } catch (err) {
        process.parentPort.postMessage({ id: req.id, error: err instanceof Error ? err.message : String(err) })
    }
})
