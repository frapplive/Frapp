# Chapter documents rules

What someone changing Documents has to know and cannot get from the code or the tests: rules that span several paths, choices that look like mistakes, and picks by Paul. The code and its tests are the record of everything else. The old text is in Git history at `c731e38`.

## Permissions

- Every read needs `members:view`. Holding `chapter_docs:manage` opens nothing its holder isn't on the list for (Paul's pick). It manages only what they can see.
- `chapter_docs:upload` and `chapter_docs:manage` still work beside folder levels. A level only ever adds to them. They stay until Stage 5 of the cutover (#6440).

## Who can see

- One file decides, `document-access.ts`, and every path that returns a document asks it: lists, one file, pins, stars, attachments and Ask. A new path asks it too.
- A file's list only narrows its folder's. `also_seen_by` is the one thing that widens, and only to Can view.
- A folder nobody picked a list for starts closed: Actives, plus its maker's tier and above (Paul, 2026-12-14). Open to everyone is `null`, sent on purpose. This covers folders made by an upload, an import, a move or Google Drive too.
- `*` passes every list. An uploader always sees their own file, except a Google Drive folder copy, because those are filed under whoever connected the folder.
- A set list always keeps the setter's own tier and those above it, so nobody can hide a file from the officers above them.
- A file or folder the member can't see answers the same 404 as one that doesn't exist, so an id never confirms that something is there.
- Deleting a role, tier or pledge class takes it off every document list. A list may not name a class year or major, because members set their own and could let themselves in.

## Folder levels

- Seeing a folder is `who_can_see` alone. A level never shows anyone a folder.
- Levels go to tiers and roles, never to groups, because Paul is removing groups (2026-11-30).
- Nobody can lower an entry that outranks them.
- A save lands only if the lists are still the ones it read (409 otherwise), so two officers never undo each other.
- "Include folders inside" changes only inner folders the caller can see that held the same lists. Hidden ones are neither changed nor counted, because a count would reveal them.
- A folder made inside another copies its parent's lists at the moment of writing, so it never starts wider than the parent has become.
- Adding at the top level still takes the chapter-wide permissions, because there is no folder there to hold a level.

## Minutes

- Posted minutes are one row with no file, no uploader and no text of their own. Who reads the row is asked of [the meeting's rule](meetings.md#who-can-read-minutes) on every read and never copied, so it can't drift.
- Renaming, deleting and who can see are done on the minutes, not on the row.
- The row is never indexed as a document, because Ask already reads minutes as their own source.
- A meeting series' folder is found by the series' first event, not by its name, so an officer's rename sticks. It shows only to a member who can see something in it, so its name never leaks.
- `GET /v1/documents` returns minutes only with `minutes=true`, because older phone builds can't read a row with no file.
- Filing at posting can miss, so a sweep files what was left out. Don't make posting depend on filing.

## Structure

- Folders are one flat list, drawn as a tree from " / " in the name. This was picked over real nesting because nesting would change who sees what.
- A folder is drawn under another only when the member has the parent. No parent is ever invented, because its name would reveal a folder they can't see.
- The "…" in a shortened Google Drive path stands for the levels left out. It is not a folder. Only a path past `DOCUMENT_FOLDER_NAME_MAX` is shortened, because a shortened folder is no longer drawn under its parent.
- A folder's page shows its whole path, on as many lines as it takes, so the folder's own name always shows.
- Resources opens from `GET /v1/documents/summary`: every folder with how many files it holds, and only the files that page shows. A folder's own files are read when it is opened. Only a search and Import a folder read every file. A chapter's Google Drive can hold thousands, and the Chapter tab once read them all to show one name.

## Folder management

- Documents store their folder's name, so renaming or deleting a folder re-files its documents in the same transaction.
- Deleting a folder deletes no file. A restricted folder hands its list to its files as they move to the top, so deleting it never opens them.

## Adding a Drive link from an answer

- The folder suggested first never shows the file to someone who couldn't see the link where it was posted (#8555). A link from minutes or a task has nothing to compare with, so none is suggested.
- A copy already filed where the member can't see it isn't mentioned.

## Rename and move

- Moving a file takes seeing both folders. An uploader can't take a file out of a folder whose list they have left, because that would open it to more people.
- Someone who moves a file only by a level needs to be able to add where it lands.
- A move of many files is all or nothing.
- The apps say who will see a file before a move. The API doesn't ask, so a new client must say it too.

## Opening things on web

- A file takes the middle with the page it was pressed on at its side. Permissions, Upload, Import, Drive settings and New minutes stand at the side of whatever page they were opened from, so an officer sees the list change as they work. Closing any of them goes back to that page.
- A folder, Meetings and Backwork are levels of Resources, and the path across the top is the way up. Opened from another page, such as a link in a message, a folder is over that page and the arrow goes back to it.

## New version

- A new version keeps the document's id, so links, pins, stars and Ask citations hold. The old file is deleted and no history is kept.
- An uploader who has lost `chapter_docs:upload` can't replace even their own file, unless they can edit its folder.
- When two versions race, the first to land wins and the other is refused.

## Event files

*(Added 2026-12-22, [#7974](https://github.com/frapplive/Frapp/issues/7974); Paul picked the drawing.)* A file uploaded from an event's page belongs to that event (`chapter_documents.event_id`).

- **Who can open it** is whoever the event invites, read from the event each time ([`events.md`](events.md)), so a changed invite changes the file at once. It has no list of its own (`PUT /v1/documents/{id}/access` with a list answers 409), and its folder's list doesn't apply to it. As with any file, its uploader and `*` always see it, and readers can be added (`also_seen_by`).
- **Who can upload one** is whoever can change the event's attachments. It takes no Documents permission. Both steps of the upload name the event (`event_id` on `POST /v1/documents/upload-url` and `POST /v1/documents`).
- **Where it lives.** In Resources, in the folder **Event files**, made by the first upload and open to the top tier alone. Anyone else sees the folder once it holds a file they can open. Renaming the folder or moving the file changes nobody's access to it.
- **When the event goes.** A deleted event's file stays with its uploader, the President and any added readers. It never falls back to its folder's list, which could be more people than the event invited. A meeting rebuilt by a series edit takes over the files of the one it replaces (`delete_replaced_occurrences`).
- **A file already in Resources** that is attached to an event keeps its own access, so an invited member who can't open it reads "You don't have access".

## Document types

- Two type names that differ only in case or punctuation are the same type. The API and the database each work this out, and must agree.
- Documents store the type's name, so renaming a type rewrites its documents in the same transaction.

## Folder import

- The import uses no AI.
- A file that looks like one already in Documents is pointed out and never refused, because documents keep no content hash to prove it.
- A document row exists only once its file does.

## Pinned and starred

- Pins are for the whole chapter and take Can manage. Stars are private: nobody else, officers included, can see who starred what.
- Anything pinned or starred that the member can no longer see is left out.

## Search

- Both apps read the whole library once and search it on the device. The list is read in pages past the database's 1,000-row limit, because one capped read once hid a chapter's oldest files without a word.
- The API's `search` parameter has no caller in either app.

## Storage

- A stored path must have exactly the shape the upload step made, under this chapter's own folder, because another spelling can name the same object.
- One stored object has one row, because deleting a document deletes its object.
- A repeated confirm returns the row only to the member who filed it.
- `GET /v1/documents/{id}` answers `downloadUrl` and chat attachments answer `download_url`. Read a document's through `selectDownloadUrl`. Don't rename either to match, because no type check would catch a client reading the wrong one.

### Two links: inline and saved

- `downloadUrl` is served inline, so never open it as a page. A viewer reads its bytes. A member's upload loaded as a page would run as whatever its author made it (Paul picked this for the phone on 2026-11-16).
- A forced download is a convenience and protects nothing. The access check happens before the link is signed.

## Preview

- PDFs are drawn by pdf.js from bytes and photos as images. The phone's PDF page has no network access. Keep it that way, because it runs over files members uploaded.
- A large PDF is read in pieces, because a member waited for the whole of a scan before seeing its first page. On web a page that turns out wider than the ones before it is drawn to their width, or the pane's where that is more, so nothing moves under the reader.
- How each file open ends is recorded, never with the file's name or id.
- A Word, Excel or PowerPoint file opens as a PDF, which Frapp makes itself the first time someone opens the file and keeps beside it (Paul, 2026-12-28, #3889). Nothing goes to an outside service. A file that won't convert, because it is broken, behind a password or over 500 pages, still downloads.
- The converter runs apart from the API, as an account with no access to anything, on a network with no way out, and is never told a file's name. LibreOffice opens files members uploaded there, so a file made to attack it must find nothing to reach, and nothing it starts or writes is left when the next chapter's file is opened.
- The PDF copy goes when its file does, and is only ever reached through the file's own access check.

## Google Drive folder

- Frapp reaches Drive only through one service account per environment that a chapter shares a folder with. It never changes a file there. What it can change is who opens a folder ([§ Access in Google Drive](#access-in-google-drive)). Reading through a member's own sign-in needs `drive.readonly`, which Google restricts and audits yearly, and the narrower `drive.file` doesn't reliably reach a folder's contents.
- The officer's Google sign-in is used once, to add the share, and never stored.
- The folder is shared with Frapp as an Editor, because a Viewer can't change who opens it. A folder shared as a Viewer before that still syncs, and only access in Drive asks for the change.
- That one account sees every chapter's shares, so being able to see a folder doesn't prove whose it is. Connecting by link takes a code made from a server-only secret and written into the folder. Connecting by the picker is proved by the officer's right to edit it.
- A folder feeds one chapter. When two chapters' trees overlap, the first to connect keeps it.
- Sync never widens who can see a copy. A file Drive moves to a wider folder is held where it was until an officer opens it up.
- Sync sets a folder's list once, when it makes the folder, and never again. A subfolder takes its parent's as it is at that moment, not as it was when the pass began.
- Each synced folder keeps which Drive folder it sits in (`drive_parent_id`), because a shortened name can't say, and who can open it in Drive depends on the folders above it.
- Drive owns a copy's name, folder and existence, so Frapp refuses to change them. The next pass would undo it.
- Sync reads every folder and every file, however many there are and however deep they sit (#9527). What it leaves out is what Documents can't hold (Forms and shortcuts, file types it doesn't take, and files over 25 MB) and what Google won't hand over. A folder Google won't open for Frapp is counted to the officer, and no folder is made for it, because it would look empty.
- A pass holds its chapter for a few minutes at a time and keeps renewing that while it works, so a big Drive can take as long as it needs and a pass that dies is picked up minutes later. Each renewal says how many files are in. A deploy hands the chapter back at once, and an officer who disconnects ends the pass at the next renewal. A pass that has copied for a long while stops and goes to the back of the line, so one big Drive never keeps another chapter waiting.
- A pass that read only part of the folder removes nothing, because a file it didn't reach looks the same as a deleted one.
- A connected folder's symbol never leaves Resources. It turns red once no sync has finished for a day (since connecting, for a folder none has finished for), or when the server has no Drive account, because a chapter's copy once stood still for twelve days with nothing on screen to say so. The server reports that second case too.
- Losing access keeps the copies. Only disconnecting removes them, and that works while the chapter's billing is locked.

## Access in Google Drive

A switch in Settings, **Access in Drive follows Frapp**, makes who can open each synced folder in Drive the same as who sees it in Frapp (#6598). It is off until an officer turns it on.

### Who opens a folder there

- Who sees a folder is asked of `document-access.ts`, never decided again. Can edit and Can manage make someone an Editor in Drive, and Can view a Viewer. Someone who may only add files (`chapter_docs:upload`) is a Viewer, because Drive has no such level.
- It is about folders. Google can't close one file to people who open its folder, so while access follows Frapp a file from Drive can't be given a who-can-see list of its own. A file shared by itself in Drive stays shared there.
- A member counts by the Google accounts on their sign-in. With none, a confirmed Gmail address they sign in with counts, because it is a Google account however they signed in. A contact email never counts, because it isn't how they sign in.
- [A role's email](rbac.md#a-roles-email) opens what the role opens, beside the officer's own account. An account that counts twice gets the higher of the two.
- Everyone else is taken off: whoever left, people who were never members, Google groups, whole domains and "anyone with the link".
- Frapp and the account that owns the connected folder keep every folder, whatever Frapp's lists say. So does the owner of a folder inside it.
- A folder in Drive passes its people on to the folders inside it. One that fewer people see than the folder above it gets Google's limited access, which lets in only the people added on it. The connected folder gets it too when the folder it sits in is shared with more people.
- Google sends no email when Frapp adds someone.

### Turning it on

- It takes Manage documents and seeing every synced folder, because the officer decides for all of them and the review names them all.
- The officer first reads who loses access, who gets it and who has no Google account. Reading the folders for that changes nothing in Drive.
- Turn on is refused when it would do anything the officer wasn't shown, or the folders were read over an hour ago. The officer looks at the new list first. A review nobody answers is dropped after a day.
- It is refused while a synced file has a list of its own. The refusal names the files, and each has to be set back to the same as its folder first.
- It works only on a folder in a My Drive. In a shared drive an Editor can't limit a folder, so a folder there only syncs.
- It takes a folder a sync has finished on, with no folder in it that Google won't open for Frapp, however many there are. Frapp can't look after a folder it can't open.
- It is refused while another chapter's connected folder sits inside this one, because whoever opens a folder in Drive opens what is in it.

### While it is on

- Someone with no Google account Frapp could share with is asked to link one when they press Open in Google Drive, and never at sign-up. Whoever holds a role that has an email isn't asked. A file added by link isn't asked about, because its sharing isn't Frapp's.
- A change that could move someone's access reaches Drive within a few minutes: a member, a role, a pledge class, a folder's lists or place, a role's email or a Google sign-in. Database triggers mark the chapter as the save commits, never in the middle of it, so two officers saving at once don't wait on each other. Anything new that decides who sees a folder has to mark it too (`mark_drive_access_due`), or Drive is a day behind.
- Every folder is read again about once a day, at a time of the chapter's own, so a change made by hand in Drive is put back then, or sooner when something changes in Frapp.
- People who should open nothing any more come off first. After each change to Drive, nobody can open a folder they couldn't before and shouldn't, so a run can stop anywhere.
- Nobody comes off until Google has taken one account Frapp wants there. Until then Frapp only adds people, and limits a folder only where nobody could be added without that.
- When Google refuses one folder, that one is left as it is, the others still follow, and Settings names it to an officer who sees it in Frapp.
- Whatever stops it, such as Frapp made a Viewer again, is tried again within minutes, then every hour.
- While someone who should open nothing can still open a folder, what Frapp can retry is tried at least every ten minutes, and a run that fails after fifteen reports it as an error.
- An address Google won't share with, most often because it is no Google account, gets nothing and doesn't hold up the folder. Settings names whose it is, and it is asked about again at the daily check.
- When a folder is moved out of the connected one, whoever Frapp added comes off it once, and it is then left alone. Anyone else on it stays.
- With no Google account on any member or role, Frapp changes nothing, because following that would empty the Drive.

### When it ends

- Turning it off, or disconnecting the folder, leaves everyone the access they have in Drive.
- A chapter that isn't paying can turn it off and not on. While it is on it keeps following, so whoever leaves still loses access.
- Losing sight of the folder stops it until Frapp can see the folder again, which it keeps looking for.

## Google Drive file by link

- A link needs the same proof code as a folder, unless anyone with the link can open the file.
- A file added because its link was open is followed only while it stays open, so a version its owner later limits never reaches the chapter.
- A linked file is renamed in Drive but deleted in Frapp. The folder sync leaves it alone.

## Upload allowlist

- One list of types is shared by the API, both apps and the storage buckets. Change them together.
- The bucket's size limit is the only real one on the server, because the size a client declares is optional and unchecked.
- A photo's location is stripped before its row is saved, on every path that files one: upload, new version and Google Drive (#6470). If that fails, the failure is reported and the photo is kept as uploaded, because a storage fault must not lose a member's photo.
