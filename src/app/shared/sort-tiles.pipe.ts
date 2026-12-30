import { Injectable, Pipe, PipeTransform } from '@angular/core';

type Label = {name: string, code?: string};
type Tile = Label | {series: Label};

function label(tile: Tile): Label {
  return 'name' in tile ? tile : tile.series;
}

@Pipe({name: 'sortTiles', standalone: false})
@Injectable()
export class SortTilesPipe implements PipeTransform {
  private readonly order = new Intl.Collator(undefined, {numeric: true, sensitivity: 'base'});

  transform<T extends Tile>(tiles: readonly T[]): T[] {
    return [...tiles].sort((a, b) => {
      const left = label(a);
      const right = label(b);
      return this.order.compare(left.code?.trim() || left.name, right.code?.trim() || right.name) ||
        this.order.compare(left.name, right.name);
    });
  }
}
