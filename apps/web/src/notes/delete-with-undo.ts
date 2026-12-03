// Deleting a Note at once, with the 5-second Undo toast, wherever a Note is shown (the Notes view, a Note pinned
// beside the Todos). Undo posts the Note's file text back. A failed delete shows in place and its toast goes.
import { toast } from 'sonner'
import { useDeleteNote, useRestoreNote, type DeletedNote } from './api'

export function useDeleteNoteWithUndo() {
  const remove = useDeleteNote()
  const restore = useRestoreNote()
  const deleteNote = (note: { id: string; version: string; title: string }, onRestored?: (id: string) => void) => {
    let deleted: Promise<DeletedNote | undefined> = Promise.resolve(undefined)
    const toastId = toast('Note deleted', {
      duration: 5000,
      description: note.title,
      action: {
        label: 'Undo',
        onClick: () => void deleted.then((gone) => gone && restore.mutate(gone, { onSuccess: () => onRestored?.(gone.id) })),
      },
    })
    deleted = remove.mutateAsync(note).catch(() => {
      toast.dismiss(toastId)
      return undefined
    })
  }
  return { deleteNote, error: remove.error?.message ?? restore.error?.message }
}
