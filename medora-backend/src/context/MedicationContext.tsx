"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  ReactNode,
} from "react";

import {
  Medication,
  getMedications,
  saveMedications,
} from "@/services/storage";

interface MedicationContextType {
  medications: Medication[];

  setMedications: (
    medications: Medication[]
  ) => void;

  addMedication: (
    medication: Medication
  ) => void;

  removeMedication: (
    id: string
  ) => void;

  updateMedication: (
    medication: Medication
  ) => void;

  toggleCompleted: (
    id: string
  ) => void;

  clearMedications: () => void;
}

const MedicationContext =
  createContext<MedicationContextType | null>(
    null
  );

export function MedicationProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [medications, setMedicationState] =
    useState<Medication[]>([]);

  useEffect(() => {
    setMedicationState(getMedications());
  }, []);

  function sync(
    meds: Medication[]
  ) {
    setMedicationState(meds);
    saveMedications(meds);
  }

  function addMedication(
    medication: Medication
  ) {
    sync([
      ...medications,
      medication,
    ]);
  }

  function removeMedication(
    id: string
  ) {
    sync(
      medications.filter(
        (m) => m.id !== id
      )
    );
  }

  function updateMedication(
    medication: Medication
  ) {
    sync(
      medications.map((m) =>
        m.id === medication.id
          ? medication
          : m
      )
    );
  }

  function toggleCompleted(
    id: string
  ) {
    sync(
      medications.map((m) =>
        m.id === id
          ? {
              ...m,
              completed:
                !m.completed,
            }
          : m
      )
    );
  }

  function clearMedications() {
    sync([]);
  }

  return (
    <MedicationContext.Provider
      value={{
        medications,

        setMedications: sync,

        addMedication,

        removeMedication,

        updateMedication,

        toggleCompleted,

        clearMedications,
      }}
    >
      {children}
    </MedicationContext.Provider>
  );
}

export function useMedication() {
  const context =
    useContext(
      MedicationContext
    );

  if (!context) {
    throw new Error(
      "useMedication must be used inside MedicationProvider."
    );
  }

  return context;
}