"use client";

import { useTransition } from "react";

import type { WriteResult } from "@/lib/refusal";
import { settle } from "@/lib/ui/settle";

import { useToast } from "./Toast";

type Action = () => Promise<WriteResult>;

/**
 * For an action behind a single button: runs it, says what came of it and
 * offers the way back where there is one.
 */
export function useAction() {
  const [pending, startTransition] = useTransition();
  const toast = useToast();

  function run(action: Action, done: string, undo?: Action): void {
    startTransition(async () => {
      const result = await settle(action());
      if (!result.ok) toast({ message: result.message });
      else toast({ message: done, ...(undo === undefined ? {} : { undo }) });
    });
  }

  return { pending, run };
}
