export class DuplicateExerciseNameError extends Error {
  constructor() {
    super('Ya existe un ejercicio activo con ese nombre')
    this.name = 'DuplicateExerciseNameError'
  }
}

export function isDuplicateExerciseNameError(error: unknown): error is DuplicateExerciseNameError {
  return error instanceof DuplicateExerciseNameError
}
