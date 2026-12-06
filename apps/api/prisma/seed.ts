import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const adminId = '00000000-0000-0000-0000-000000000001';
  const userId = '00000000-0000-0000-0000-000000000002';

  const admin = await prisma.user.upsert({
    where: { email: 'admin@jobin.local' },
    update: {},
    create: {
      id: adminId,
      email: 'admin@jobin.local',
      role: 'admin',
    },
  });

  const user = await prisma.user.upsert({
    where: { email: 'demo@jobin.local' },
    update: {},
    create: {
      id: userId,
      email: 'demo@jobin.local',
      role: 'user',
    },
  });

  const existingSample = await prisma.submission.findFirst({
    where: { userId: user.id },
  });

  if (!existingSample) {
    await prisma.submission.create({
      data: {
        userId: user.id,
        inputType: 'text',
        rawText:
          'Senior Backend Engineer at Acme Cloud Corp. Contact: hr@acmecloud.example. Salary: $160,000/yr. Remote US.',
        normalizedText:
          'Senior Backend Engineer at Acme Cloud Corp. Contact: hr@acmecloud.example. Salary: $160,000/yr. Remote US.',
        status: 'completed',
        stageProgress: {
          ingest: 'completed',
          extract: 'completed',
          verify: 'completed',
          analyse: 'completed',
          score: 'completed',
        },
        extractedJob: {
          create: {
            company: 'Acme Cloud Corp',
            recruiterName: null,
            recruiterTitle: null,
            email: 'hr@acmecloud.example',
            phone: null,
            website: 'https://acmecloud.example',
            location: 'Remote US',
            salary: '$160,000/yr',
            jobTitle: 'Senior Backend Engineer',
            description:
              'Senior Backend Engineer at Acme Cloud Corp. Contact: hr@acmecloud.example. Salary: $160,000/yr. Remote US.',
            fieldConfidence: { company: 0.5, email: 0.5, jobTitle: 0.5 },
          },
        },
        checks: {
          create: [
            {
              category: 'website',
              name: 'stub-domain-check',
              status: 'incomplete',
              riskContribution: 0,
              evidence: 'Stub verification check (pending Module 3 implementation).',
              source: 'stub',
            },
          ],
        },
        riskResult: {
          create: {
            score: 15,
            level: 'low',
            confidence: 0.25,
            reasons: [
              {
                checkName: 'stub-domain-check',
                category: 'website',
                impact: 0,
                summary: 'Stubbed baseline score for seeded sample.',
                evidence: 'Module 3-4 will compute live verification and scoring.',
              },
            ],
            recommendations: [
              'Verify the company domain independently before sharing personal documents.',
            ],
            scoringVersion: '0.1.0-stub',
          },
        },
      },
    });
  }

  console.log(`Seeded users: ${admin.email} (admin), ${user.email} (user)`);
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
