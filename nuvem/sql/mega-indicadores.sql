-- Carteira atual; dimensões origem e responsável independentes e não somáveis entre si.
create function public.iad_indicadores_carteira(p_tenant uuid)
returns table(dimensao text,referencia uuid,nome text,total bigint,abertas bigint,nutricao bigint,ganhas bigint,encerradas_outras bigint,valor_aberto numeric,valor_ganho numeric,ganhas_sem_valor bigint)
language sql stable security invoker set search_path='' as $f$
 with base as materialized (
  select o.dono_id,fo.finder_id,o.valor,o.desfecho,o.nutricao,
   coalesce(o.desfecho->>'tipo','')='ganho' ganho,
   (o.desfecho is null or o.desfecho='null'::jsonb) aberta,
   case when jsonb_typeof(o.desfecho->'valorFinal')='number' then (o.desfecho->>'valorFinal')::numeric end valor_final
  from public.oportunidades o left join public.finder_origens fo on fo.tenant_id=o.tenant_id and fo.oportunidade_id=o.id
  where o.tenant_id=p_tenant and auth.uid() is not null and
   ((select public.sou_admin()) or ((select public.sou_gestor()) and p_tenant=(select public.meu_tenant())))
 ), dimensoes as (
  select 'empresa'::text dimensao,p_tenant referencia,b.* from base b
  union all select 'responsavel',b.dono_id,b.* from base b
  union all select 'finder',b.finder_id,b.* from base b
 ), agregado as (
  select d.dimensao,d.referencia,count(*) total,count(*) filter(where aberta) abertas,
   count(*) filter(where aberta and nutricao is not null and nutricao<>'null'::jsonb) nutricao,
   count(*) filter(where ganho) ganhas,count(*) filter(where not aberta and not ganho) encerradas_outras,
   coalesce(sum(valor) filter(where aberta),0) valor_aberto,coalesce(sum(valor_final) filter(where ganho),0) valor_ganho,
   count(*) filter(where ganho and valor_final is null) ganhas_sem_valor
  from dimensoes d group by d.dimensao,d.referencia
 )
 select a.dimensao,a.referencia,case a.dimensao when 'empresa' then 'Total da empresa'
  when 'finder' then coalesce(f.nome,'Sem origem Finder') else coalesce(p.nome,case when a.referencia is null then 'Sem responsável' else 'Responsável não disponível' end) end,
  a.total,a.abertas,a.nutricao,a.ganhas,a.encerradas_outras,a.valor_aberto,a.valor_ganho,a.ganhas_sem_valor
 from agregado a left join public.finders f on a.dimensao='finder' and f.tenant_id=p_tenant and f.id=a.referencia
 left join public.iad_equipe_comercial(p_tenant) p on a.dimensao='responsavel' and p.id=a.referencia
 order by a.dimensao,3,a.referencia
$f$;
revoke all on function public.iad_indicadores_carteira(uuid) from public,anon,authenticated;
grant execute on function public.iad_indicadores_carteira(uuid) to authenticated;
