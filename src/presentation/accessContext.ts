import { createContext } from 'react';
import type { Access } from './workspace';
export const AccessContext = createContext<Access | null>(null);
