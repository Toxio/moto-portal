-- CreateTable
CREATE TABLE "forum_entries" (
    "id" SERIAL NOT NULL,
    "category" TEXT NOT NULL,
    "parentId" INTEGER,
    "authorId" TEXT NOT NULL,
    "title" TEXT,
    "body" TEXT NOT NULL,
    "pinned" BOOLEAN NOT NULL DEFAULT false,
    "locked" BOOLEAN NOT NULL DEFAULT false,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "moderationNote" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "activity" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "forum_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "forum_reports" (
    "entryId" INTEGER NOT NULL,
    "reporterId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "forum_reports_pkey" PRIMARY KEY ("entryId","reporterId")
);

-- CreateTable
CREATE TABLE "forum_photos" (
    "entryId" INTEGER NOT NULL,
    "image" BYTEA NOT NULL,
    "thumbnail" BYTEA NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,

    CONSTRAINT "forum_photos_pkey" PRIMARY KEY ("entryId")
);

-- CreateTable
CREATE TABLE "forum_likes" (
    "entryId" INTEGER NOT NULL,
    "userId" TEXT NOT NULL,

    CONSTRAINT "forum_likes_pkey" PRIMARY KEY ("entryId","userId")
);

-- CreateIndex
CREATE INDEX "forum_entries_category_parentId_hidden_pinned_activity_idx" ON "forum_entries"("category", "parentId", "hidden", "pinned", "activity");

-- CreateIndex
CREATE INDEX "forum_entries_parentId_id_idx" ON "forum_entries"("parentId", "id");

-- AddForeignKey
ALTER TABLE "forum_entries" ADD CONSTRAINT "forum_entries_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "forum_entries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "forum_entries" ADD CONSTRAINT "forum_entries_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "forum_reports" ADD CONSTRAINT "forum_reports_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "forum_entries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "forum_reports" ADD CONSTRAINT "forum_reports_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "forum_photos" ADD CONSTRAINT "forum_photos_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "forum_entries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "forum_likes" ADD CONSTRAINT "forum_likes_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "forum_entries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "forum_likes" ADD CONSTRAINT "forum_likes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

