import { GoogleGenerativeAI } from '@google/generative-ai'

// Free-tier Gemini 2.5 Flash — same interface as callClaude() so router.ts
// (and any other caller doing simple prompt-in/text-out completions) swaps
// between them without touching call sites.
export async function callGemini(prompt: string, options?: { maxTokens?: number }): Promise<string> {
  if (!process.env.GOOGLE_AI_API_KEY) {
    throw new Error('GOOGLE_AI_API_KEY is missing')
  }

  try {
    const genAI = new GoogleGenerativeAI(process.env.GOOGLE_AI_API_KEY)
    const model = genAI.getGenerativeModel({
      model: 'gemini-flash-latest',
      generationConfig: { maxOutputTokens: options?.maxTokens ?? 1500 },
    })

    const result = await model.generateContent(prompt)
    return result.response.text()
  } catch (error) {
    console.error('Gemini API Error:', error)
    throw error
  }
}