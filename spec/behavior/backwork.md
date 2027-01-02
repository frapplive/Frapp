# Backwork rules

What someone changing backwork has to know and can't get from the code or the tests: why redaction works the way it does, which gaps are accepted, and rules shared by more than one path. The code and its tests are the record of the rest. The old text is in Git history at `c731e38`.

## Auto-Vivification

- Creating a department or professor on upload and saving the file are separate writes. A failed upload can leave a new department behind, and the next upload uses it again, so nothing is duplicated.
- One shared rule trims and upper-cases department codes for the API and the apps, so "math" and "MATH" are one department.

## Course Names

- A course number is stored without its department code. One shared function reads "MATH 2010" as 2010, and every lookup uses it, so a file never lands in a second copy of its course.
- Anyone who can upload may name a course that has no name and add nicknames. Changing a name, removing a nickname and deleting a course need `backwork:admin`.
- Each course edit is one SQL statement on the row as it is at that moment, so two members editing at once don't drop each other's nicknames.
- An upload never fails because naming its course failed.

## Taxonomy Admin

- Deleting a department or professor still in use is refused, because the foreign key would silently blank the field on every file. Merging is the way to clear it.
- Merging is not one transaction. A file uploaded in the middle can end with a blank field, and a nickname saved in the middle can be lost. This is accepted, because merges are rare.
- A department merge moves its courses before it deletes the old department, because the delete cascades to them.
- `backwork:admin` alone doesn't allow uploading.

## Duplicate Prevention

- The hash is of the file as uploaded, after flattening. The same PDF flattened in two browsers has two hashes, so the check misses it (#5249).

## Storage

- A row is refused when its path is outside the chapter's folder, names no uploaded file, or is another row's file. Without the last check a member could register a row on someone's file and delete the file with it.
- Deleting a row keeps the file when another row still names it.
- The forced download is not a boundary, because its parameter is outside the link's signature and can be dropped. The types the bucket allows are the boundary.
- The size limit equals the hosted project's own storage limit, so raising it means raising that in Supabase too.

## Browsing and Search

- Files are read by class, because a class is what a member comes for. A class is a department and a course number, and files that name no class are together under Other files.
- A class's page lists its files by kind, exams first, and the newest term first in each.
- On web a file opens in Frapp's own viewer with its class at the side, and Download is in its menu. Frapp makes no PDF copy of a Backwork file, so a Word, Excel or PowerPoint file can only be downloaded.
- Upload opened from a class starts with its department and course number, on every file of a batch. They stay editable, because a folder dropped on one class can hold another's exam. A file keeps the class it was added from when Upload is opened from another, because the batch outlives the page.
- A zip is offered only on a narrowed list and only up to a set number of files, because a member must not pull the whole archive at once (Paul, 2026-11-05). The API holds the file count. The size limit is held only in the browser, because no file's size is recorded at upload.
- The browser builds the zip, so the API never carries the files.

## PDF Redaction

- A flattened page is an image with the boxes burned in, because a box laid over a PDF leaves the text under it selectable.
- A Student Copy is always flattened on the member's own device, and no path uploads its original.
- The phone can't cover a name or flatten a page, so it takes one Blank Copy or Answer Key at a time and sends a Student Copy to web. What it takes is filed for the chapter at once, never as a draft.
- A text item that touches a box is left out of the search layer whole, because a box that clips a name must drop the whole name.
- Text the rendered page doesn't show is left out as well, because an earlier tool's black bar or white text can hide a name. The check looks for ink, so hidden text over a photo or pattern is still kept. This is a known limit.
- A flattened file is named from the title the member checked, never from the original file name, because a Student Copy's name is often the student's.
- A batch belongs to one account and one chapter and ends when either changes, so a file is never filed under the wrong one.

## Drafts and the Review Table

- Only its uploader sees a draft, and no list, search or download link shows it to anyone else. It still counts as a duplicate for the whole chapter, and the refusal says a draft holds the file.
- A department or professor typed in a draft is created only when the draft is published, so half a name never shows in someone else's filters.
- A draft saved without its pages being looked at can't be published or read by the AI until its uploader checks them, because a name the suggested boxes missed could still be on it.
- Drafts don't expire yet, and deleting an account leaves them (#5213). An admin can delete anyone's through the API.

## AI Fill

- The AI reads only a flattened and checked draft, never an original and never the file name, because either can carry a student's name.
- It fills only empty fields the uploader can see, and never pairs its own course with a department the uploader typed.
- It needs the chapter's questions switch and the uploader's own yes. It has no setting of its own.
