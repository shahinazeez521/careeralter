import express from 'express';
import cors from 'cors';
import multer from 'multer';
import { PDFParse } from 'pdf-parse';
import { search } from 'duck-duck-scrape';
import Groq from 'groq-sdk';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '../groqapi.env') });

const app = express();
app.use(cors());
app.use(express.json());

const upload = multer({ storage: multer.memoryStorage() });

const groq = new Groq({
    apiKey: process.env.GROQ_API_KEY || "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"
});

app.post('/api/analyze', upload.single('resume'), async (req, res) => {
    try {
        const { objective } = req.body;
        const resumeFile = req.file;

        if (!objective || !resumeFile) {
            return res.status(400).json({ error: "Missing objective or resume file." });
        }

        const parser = new PDFParse({ data: resumeFile.buffer });
        const result = await parser.getText();
        let resumeText = result.text;

        const prompt = `Analyze the following resume against the role objective: "${objective}".
Provide a JSON response with the following structure (MUST be valid JSON):
{
  "matchScore": 84, // A number between 0 and 100
  "tier": "Senior Tier Analysis", // E.g., Junior, Mid, Senior based on the objective and resume
  "coreCompetencies": [
     { "name": "Skill 1", "score": 90 },
     { "name": "Skill 2", "score": 75 }
  ],
  "attributes": ["Auto-Layout Expert", "B2B SaaS"], // Up to 5
  "gaps": [
     { "name": "Strategic Thinking", "type": "Critical Path", "description": "Evidence of long-term business impact is missing." }
  ],
  "roadmap": [
     { "title": "Advanced Product Analytics", "status": "Active Module", "description": "Synthesize data.", "whatToLearn": "Specific topics to learn.", "howToLearn": "Step-by-step learning approach.", "youtubeSearchQuery": "Advanced product analytics tutorial" }
  ],
  "marketDemandTrends": {
     "growthPercentage": 42,
     "primaryCriterion": "AI-Native Orchestration"
  }
}

Resume Text:
${resumeText.substring(0, 10000)} // Limit context size
`;

        const completion = await groq.chat.completions.create({
            messages: [{ role: "user", content: prompt }],
            model: "llama-3.3-70b-versatile",
            temperature: 0.1,
            response_format: { type: "json_object" }
        });

        const analysis = JSON.parse(completion.choices[0].message.content);

        // Fetch free resources for roadmaps
        for(let step of analysis.roadmap) {
           try {
             const query = step.youtubeSearchQuery || step.title;
             const result = await search(`site:youtube.com ${query}`);
             step.resources = result.results.slice(0, 3).map(r => ({ title: r.title, url: r.url }));
           } catch (e) {
             step.resources = [];
           }
        }

        res.json({ analysis });
    } catch (err) {
        console.error("ANALYSIS ERROR: ", err);
        res.status(500).json({ error: err.message || "Failed to analyze resume" });
    }
});

app.post('/api/roadmap', async (req, res) => {
    try {
        const { role } = req.body;
        
        if (!role) {
            return res.status(400).json({ error: "Missing role parameter." });
        }

        const prompt = `Generate a detailed, step-by-step learning roadmap for a complete beginner to become a professional "${role}".
Provide a JSON response with the following structure (MUST be valid JSON):
{
  "role": "${role}",
  "roadmap": [
     { 
       "title": "Module Title (e.g., Fundamentals of React)", 
       "status": "Step 1", 
       "description": "Brief description of what this module covers.", 
       "whatToLearn": "Specific topics to learn.", 
       "howToLearn": "Step-by-step learning approach.", 
       "youtubeSearchQuery": "React fundamentals tutorial for beginners" 
     }
  ]
}
Make sure you provide at least 5 step-by-step modules to go from beginner to job-ready.`;

        const completion = await groq.chat.completions.create({
            messages: [{ role: "user", content: prompt }],
            model: "llama-3.3-70b-versatile",
            temperature: 0.1,
            response_format: { type: "json_object" }
        });

        const analysis = JSON.parse(completion.choices[0].message.content);

        // Fetch free resources for roadmaps
        for(let step of analysis.roadmap) {
           try {
             const query = step.youtubeSearchQuery || step.title;
             const result = await search(`site:youtube.com ${query}`);
             step.resources = result.results.slice(0, 3).map(r => ({ title: r.title, url: r.url }));
           } catch (e) {
             step.resources = [];
           }
        }

        res.json({ roadmap: analysis.roadmap, role: analysis.role });
    } catch (err) {
        console.error("ROADMAP ERROR: ", err);
        res.status(500).json({ error: err.message || "Failed to generate roadmap" });
    }
});

const PORT = 3001;
app.listen(PORT, () => console.log(`Backend running on port ${PORT}`));
