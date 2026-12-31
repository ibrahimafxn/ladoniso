import { Pipe, PipeTransform } from '@angular/core';

type ClassName = { nom: string; niveau?: string | null };

/** Conserve le niveau des classes nommées, sans doubler « CP1 » ou « 7e année ». */
export function classLabel({ nom, niveau }: ClassName): string {
  const name = nom.trim();
  const level = niveau?.trim();
  if (!level) return name;
  const normalized = name.toLowerCase();
  const prefix = level.toLowerCase();
  const alreadyNamed = normalized.startsWith(prefix) &&
    !/[\p{L}\p{N}]/u.test(normalized.slice(prefix.length, prefix.length + 1));
  return alreadyNamed ? name : name + ' (' + level + ')';
}

@Pipe({ name: 'classLabel', standalone: true })
export class ClassLabelPipe implements PipeTransform {
  transform(section: ClassName): string {
    return classLabel(section);
  }
}
