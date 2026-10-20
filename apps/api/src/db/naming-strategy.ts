import { createHash } from 'node:crypto';
import { DefaultNamingStrategy, type NamingStrategyInterface, type Table, type View } from 'typeorm';

// docs/ERD.md "이름 규칙". 데코레이터에 이름을 직접 주면 그 이름이 우선한다.
const PG_MAX = 63; // Postgres 식별자 최대 길이

export function snake(name: string): string {
  return name
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2')
    .replace(/[\s-]+/g, '_')
    .toLowerCase();
}

function short(text: string): string {
  return createHash('sha1').update(text).digest('hex').slice(0, 8);
}

// 63자를 넘으면 잘라내고 해시를 붙여 서로 겹치지 않게 한다.
function fit(name: string): string {
  return name.length <= PG_MAX ? name : `${name.slice(0, PG_MAX - 9)}_${short(name)}`;
}

export class TeumNamingStrategy extends DefaultNamingStrategy implements NamingStrategyInterface {
  private table(tableOrName: Table | View | string): string {
    const name = typeof tableOrName === 'string' ? tableOrName : tableOrName.name;
    return name.split('.').pop()!;
  }

  private cols(columnNames: string[]): string {
    return columnNames.map(snake).join('_');
  }

  override tableName(targetName: string, userSpecifiedName: string | undefined): string {
    return userSpecifiedName ?? snake(targetName);
  }

  override columnName(propertyName: string, customName: string | undefined, embeddedPrefixes: string[]): string {
    return customName ?? snake([...embeddedPrefixes, propertyName].join('_'));
  }

  override relationName(propertyName: string): string {
    return propertyName;
  }

  override joinColumnName(relationName: string, referencedColumnName: string): string {
    return snake(`${relationName}_${referencedColumnName}`);
  }

  override joinTableName(firstTableName: string, _second: string, firstPropertyName: string): string {
    return snake(`${firstTableName}_${firstPropertyName}`);
  }

  override joinTableColumnName(tableName: string, propertyName: string, columnName?: string): string {
    return snake(`${tableName}_${columnName ?? propertyName}`);
  }

  override primaryKeyName(tableOrName: Table | string): string {
    return fit(`pk_${this.table(tableOrName)}`);
  }

  override uniqueConstraintName(tableOrName: Table | string, columnNames: string[]): string {
    return fit(`uq_${this.table(tableOrName)}_${this.cols(columnNames)}`);
  }

  override relationConstraintName(tableOrName: Table | string, columnNames: string[], where?: string): string {
    const base = `uq_${this.table(tableOrName)}_${this.cols(columnNames)}`;
    return fit(where ? `${base}_${short(where)}` : base);
  }

  override foreignKeyName(tableOrName: Table | string, columnNames: string[]): string {
    return fit(`fk_${this.table(tableOrName)}_${this.cols(columnNames)}`);
  }

  // 같은 칼럼에 조건만 다른 부분 인덱스가 둘일 수 있어서 조건이 있으면 해시를 붙인다.
  override indexName(tableOrName: Table | View | string, columnNames: string[], where?: string): string {
    const base = `idx_${this.table(tableOrName)}_${this.cols(columnNames)}`;
    return fit(where ? `${base}_${short(where)}` : base);
  }

  override defaultConstraintName(tableOrName: Table | string, columnName: string): string {
    return fit(`df_${this.table(tableOrName)}_${snake(columnName)}`);
  }

  // CHECK는 데코레이터에 뜻이 드러나는 이름을 주는 게 원칙. 안 주면 식 해시로.
  override checkConstraintName(tableOrName: Table | string, expression: string, isEnum?: boolean): string {
    return fit(`ck_${this.table(tableOrName)}_${isEnum ? 'enum_' : ''}${short(expression)}`);
  }

  override exclusionConstraintName(tableOrName: Table | string, expression: string): string {
    return fit(`xc_${this.table(tableOrName)}_${short(expression)}`);
  }
}
