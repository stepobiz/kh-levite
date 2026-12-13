-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_auen_attribute_type" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "code" TEXT NOT NULL,
    "description" TEXT,
    "data_type" TEXT NOT NULL,
    "options" TEXT,
    "parent_attribute_id" INTEGER,
    CONSTRAINT "auen_attribute_type_parent_attribute_id_fkey" FOREIGN KEY ("parent_attribute_id") REFERENCES "auen_attribute_type" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_auen_attribute_type" ("code", "data_type", "description", "id", "options") SELECT "code", "data_type", "description", "id", "options" FROM "auen_attribute_type";
DROP TABLE "auen_attribute_type";
ALTER TABLE "new_auen_attribute_type" RENAME TO "auen_attribute_type";
CREATE UNIQUE INDEX "auen_attribute_type_code_key" ON "auen_attribute_type"("code");
CREATE INDEX "auen_attribute_type_parent_attribute_id_idx" ON "auen_attribute_type"("parent_attribute_id");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
