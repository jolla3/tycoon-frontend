'use client';

// Shared accessible confirmation dialog (replaces window.confirm).
// MUI Dialog supplies focus trapping, Escape/backdrop close and accessible
// labelling. Destructive confirm labels name the verb + object, and optional
// typed confirmation protects irreversible actions.

import { useEffect, useId, useState, type ReactNode } from 'react';
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Stack,
  TextField,
  Typography,
} from '@mui/material';

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  color?: 'primary' | 'error' | 'warning' | 'secondary';
  confirming?: boolean;
  /** When set, the user must type this exact phrase before confirming. */
  confirmationPhrase?: string;
  onConfirm: () => void;
  onClose: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancel',
  color = 'warning',
  confirming = false,
  confirmationPhrase,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  const titleId = useId();
  const descriptionId = useId();
  const [typed, setTyped] = useState('');

  useEffect(() => {
    if (open) setTyped('');
  }, [open]);

  const phraseMatches = !confirmationPhrase || typed.trim() === confirmationPhrase;

  return (
    <Dialog
      open={open}
      onClose={() => { if (!confirming) onClose(); }}
      fullWidth
      maxWidth="xs"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
    >
      <DialogTitle id={titleId}>{title}</DialogTitle>
      <DialogContent>
        <DialogContentText id={descriptionId} component="div">
          {description}
        </DialogContentText>
        {confirmationPhrase ? (
          <Stack spacing={1} sx={{ mt: 2 }}>
            <Typography variant="body2" color="text.secondary">
              This action cannot be undone. Type <strong>{confirmationPhrase}</strong> to confirm.
            </Typography>
            <TextField
              autoFocus
              size="small"
              label={`Type ${confirmationPhrase} to confirm`}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              disabled={confirming}
              autoComplete="off"
            />
          </Stack>
        ) : null}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose} disabled={confirming} variant="outlined" autoFocus={!confirmationPhrase}>
          {cancelLabel}
        </Button>
        <Button
          onClick={onConfirm}
          disabled={confirming || !phraseMatches}
          variant="contained"
          color={color}
        >
          {confirming ? 'Working…' : confirmLabel}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
