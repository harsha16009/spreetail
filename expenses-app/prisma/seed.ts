import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient({
  datasources: { db: { url: 'file:./dev.db' } }
})

async function main() {
  // Clear all existing data in correct order (respect foreign keys)
  await prisma.anomaly.deleteMany()
  await prisma.importLog.deleteMany()
  await prisma.payment.deleteMany()
  await prisma.expenseSplit.deleteMany()
  await prisma.expense.deleteMany()
  await prisma.groupMember.deleteMany()
  await prisma.group.deleteMany()
  await prisma.user.deleteMany()

  console.log('🗑️  Cleared existing data.')

  // Create Group
  const group = await prisma.group.create({
    data: { name: 'Flatmates' }
  })

  // Create Users (once each)
  const aisha = await prisma.user.create({ data: { name: 'Aisha' } })
  const rohan = await prisma.user.create({ data: { name: 'Rohan' } })
  const priya = await prisma.user.create({ data: { name: 'Priya' } })
  const meera = await prisma.user.create({ data: { name: 'Meera' } })
  const dev   = await prisma.user.create({ data: { name: 'Dev'   } })
  const sam   = await prisma.user.create({ data: { name: 'Sam'   } })

  // Add members with their actual join/leave dates
  await prisma.groupMember.createMany({
    data: [
      { groupId: group.id, userId: aisha.id, joinedAt: new Date('2024-02-01') },
      { groupId: group.id, userId: rohan.id, joinedAt: new Date('2024-02-01') },
      { groupId: group.id, userId: priya.id, joinedAt: new Date('2024-02-01') },
      { groupId: group.id, userId: meera.id, joinedAt: new Date('2024-02-01'), leftAt: new Date('2024-03-31') },
      { groupId: group.id, userId: dev.id,   joinedAt: new Date('2024-03-20') },
      { groupId: group.id, userId: sam.id,   joinedAt: new Date('2024-04-15') },
    ]
  })

  console.log('✅ Database seeded with 1 group and 6 unique roommates!')
}

main()
  .catch((e) => { console.error(e); process.exit(1) })
  .finally(async () => { await prisma.$disconnect() })
