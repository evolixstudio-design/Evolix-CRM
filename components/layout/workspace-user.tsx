'use client';
import {createContext,useContext} from 'react';
import type {AuthUser} from '@/types';
export const WorkspaceUserContext=createContext<AuthUser|null>(null);
export function useWorkspaceUser(){return useContext(WorkspaceUserContext)}
