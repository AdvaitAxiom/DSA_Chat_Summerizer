/**
 * Vercel Serverless Function: /api/summarize
 * Keeps your GEMINI_API_KEY 100% hidden on the server side.
 */
export default async function handler(req, res) {
    // Only allow POST requests
    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method Not Allowed. Use POST.' });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
        return res.status(500).json({
            error: 'Server configuration missing: GEMINI_API_KEY is not set in Vercel Environment Variables.'
        });
    }

    const { rawContent, linkUrl, topicHint } = req.body || {};

    if (!rawContent || typeof rawContent !== 'string' || !rawContent.trim()) {
        return res.status(400).json({ error: 'Missing chat content to analyze.' });
    }

    const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${apiKey}`;

    const systemPrompt = `You are an expert Data Structures & Algorithms (DSA) mentor and technical note-taker.
Analyze the provided DSA chat transcript or webpage text. Extract and organize the session into a structured study guide.
Rules:
1. "questionSummary": Clearly summarize the DSA problem statement, input/output expectations, and constraints.
2. "myCode": Extract the user's attempted code cleanly. If the user didn't provide code in the chat, write "// No initial user code provided in the chat."
3. "geminiCode": Extract Gemini's optimal/corrected code cleanly. If Gemini didn't provide code, provide the optimal solution for the discussed question.
4. "mistakesMade": List specific logical bugs, edge cases missed, syntax errors, or time/space complexity bottlenecks in the user's approach. Be constructive and exact.
5. "thingsToRemember": List actionable key takeaways, DSA patterns, boundary conditions, and complexity insights for future revision.`;

    const userPrompt = `
Topic Hint: ${topicHint || 'Auto-detect from conversation'}
Chat Link: ${linkUrl || 'Not provided'}

Chat Content:
${rawContent.slice(0, 30000)}
`;

    const payload = {
        contents: [{ parts: [{ text: userPrompt }] }],
        systemInstruction: { parts: [{ text: systemPrompt }] },
        generationConfig: {
            responseMimeType: "application/json",
            responseSchema: {
                type: "OBJECT",
                properties: {
                    problemTitle: { type: "STRING", description: "Concise title of the DSA problem" },
                    dsaTopic: { type: "STRING", description: "Primary DSA topic/pattern (e.g., Sliding Window, Dynamic Programming, Graphs)" },
                    complexitySummary: { type: "STRING", description: "Optimal Time & Space complexity (e.g., Time: O(N) | Space: O(K))" },
                    programmingLanguage: { type: "STRING", description: "Programming language used (e.g., Python, C++, Java, JavaScript)" },
                    questionSummary: { type: "STRING", description: "Clear, concise summary of the problem statement and constraints" },
                    myCode: { type: "STRING", description: "The user's initial code attempt, formatted with proper indentation" },
                    geminiCode: { type: "STRING", description: "Gemini's optimal/corrected code solution, formatted with proper indentation" },
                    mistakesMade: {
                        type: "ARRAY",
                        items: { type: "STRING" },
                        description: "Specific mistakes, bugs, or inefficiencies in the user's code/thinking"
                    },
                    thingsToRemember: {
                        type: "ARRAY",
                        items: { type: "STRING" },
                        description: "Key takeaways, patterns, and edge cases to remember for revision"
                    }
                },
                required: [
                    "problemTitle",
                    "dsaTopic",
                    "complexitySummary",
                    "programmingLanguage",
                    "questionSummary",
                    "myCode",
                    "geminiCode",
                    "mistakesMade",
                    "thingsToRemember"
                ]
            }
        }
    };

    try {
        const geminiResponse = await fetch(apiUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        if (!geminiResponse.ok) {
            const errText = await geminiResponse.text();
            return res.status(geminiResponse.status).json({
                error: `Gemini API failed (${geminiResponse.status}): ${errText}`
            });
        }

        const result = await geminiResponse.json();
        const text = result?.candidates?.[0]?.content?.parts?.[0]?.text;

        if (!text) {
            return res.status(502).json({ error: 'Empty response received from Gemini API.' });
        }

        // Strip accidental markdown code fences if present before parsing
        const cleanedJson = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
        return res.status(200).json(JSON.parse(cleanedJson));
    } catch (error) {
        console.error('Serverless Summarize Error:', error);
        return res.status(500).json({ error: error.message || 'Internal Server Error' });
    }
}