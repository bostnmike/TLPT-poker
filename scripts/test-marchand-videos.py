"""Read-only cold-start and failure checks for all canonical video source tables."""
import copy
import json
import tempfile
import unittest
from pathlib import Path
from marchand_video_bindings import load_bindings, literal_video_parts, require_coverage, synchronize_video


class VideoBindingTests(unittest.TestCase):
    def fixture(self, sheet='Goals & Games', source_label='Watch Goal'):
        field='Goal Video' if sheet=='Goals & Games' else 'Video URL'
        binding={'inventoryId':900,'key':'goal-900','videoUrl':'https://www.youtube.com/watch?v=ORi2u7JyVdI','videoLabel':'Watch Goal','videoProvider':'youtube','videoId':'ORi2u7JyVdI'}
        return {'inventoryId':900,'key':'goal-900','sourceSheet':sheet},[{'label':field,'value':source_label,'url':binding['videoUrl']}],{900:binding}

    def test_cold_and_stale_import_for_all_six_tables(self):
        for sheet in ['Goals & Games','Milestones','Road to History','Road to Repeat','Hockey Fights Cancer','Warm-Up Pucks']:
            for seeded in [False,True]:
                with self.subTest(sheet=sheet,seeded=seeded):
                    r,f,b=self.fixture(sheet)
                    if seeded:r.update(videoUrl='https://www.youtube.com/watch?v=Yhyn78DaaCU',videoProvider='youtube',videoId='Yhyn78DaaCU',videoLabel='Old clip')
                    original=copy.deepcopy(f);synchronize_video(r,f,b)
                    for k in ['videoUrl','videoLabel','videoProvider','videoId']:self.assertEqual(r[k],b[900][k])
                    self.assertEqual(f,original)

    def test_blank_canonical_cell_cannot_inherit_previous_output(self):
        for sheet in ['Goals & Games','Milestones','Road to History','Road to Repeat','Hockey Fights Cancer','Warm-Up Pucks']:
            r,f,b=self.fixture(sheet);r.update(videoUrl=b[900]['videoUrl'],videoId=b[900]['videoId']);f[0].update(value='',url='')
            with self.assertRaises(ValueError):synchronize_video(r,f,b)

    def test_literal_url_and_friendly_public_label_stay_distinct(self):
        r,f,b=self.fixture(source_label='https://www.youtube.com/watch?v=ORi2u7JyVdI');f[0]['url']='';synchronize_video(r,f,b)
        self.assertEqual(r['videoLabel'],'Watch Goal');self.assertEqual(f[0]['value'],b[900]['videoUrl'])

    def test_hyperlink_only_source_is_not_skipped(self):
        r,f,b=self.fixture(source_label='');synchronize_video(r,f,b);self.assertEqual(r['videoId'],'ORi2u7JyVdI')

    def test_changed_source_replaces_stale_provider_and_id(self):
        r,f,b=self.fixture();r.update(videoUrl=b[900]['videoUrl'],videoProvider='nhl',videoId='6335868297112');synchronize_video(r,f,b)
        self.assertEqual((r['videoProvider'],r['videoId']),('youtube','ORi2u7JyVdI'))
        self.assertEqual(literal_video_parts(b[900]['videoUrl']),('youtube','ORi2u7JyVdI'))

    def test_missing_and_extra_new_id_bindings_block(self):
        r,f,b=self.fixture()
        with self.assertRaises(ValueError):synchronize_video(r,f,{})
        with self.assertRaises(ValueError):require_coverage([r,dict(r,inventoryId=901,key='goal-901')],b)
        with self.assertRaises(ValueError):require_coverage([],b)

    def test_conflicting_cell_and_mismatched_clip_block(self):
        r,f,b=self.fixture();f[0]['value']='https://www.youtube.com/watch?v=Yhyn78DaaCU'
        with self.assertRaises(ValueError):synchronize_video(r,f,b)
        r,f,b=self.fixture();b[900]['videoId']='Yhyn78DaaCU'
        with self.assertRaises(ValueError):synchronize_video(r,f,b)

    def test_explicit_recap_resolution_is_independent_of_previous_record(self):
        r,f,b=self.fixture();url='https://www.nhl.com/news/boston-washington-recap';f[0]['url']=url;b[900].update(videoUrl=url,videoProvider='nhl',videoId='6335868297112');synchronize_video(r,f,b)
        self.assertEqual(r['videoId'],'6335868297112')
        b[900]['videoId']=''
        with self.assertRaises(ValueError):synchronize_video(r,f,b)

    def test_game_ids_unsafe_hosts_and_missing_source_fields_block(self):
        for url in ['https://www.nhl.com/gamecenter/2017020511','https://www.nhl.com/video/c-2017020511','https://youtube.com.evil.invalid/watch?v=ORi2u7JyVdI']:
            with self.assertRaises(ValueError):literal_video_parts(url)
        r,f,b=self.fixture()
        for fields in [[],f+f]:
            with self.assertRaises(ValueError):synchronize_video(r,fields,b)

    def test_duplicate_private_and_unapproved_binding_fields_block(self):
        r,f,b=self.fixture();valid={'schema_version':1,'records':list(b.values())}
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'binding.json'
            for data in [dict(valid,canonicalRevision='private'),dict(valid,records=list(b.values())*2),dict(valid,records=[dict(b[900],source_label='private')]),dict(valid,records=[dict(b[900],videoLabel=None)])]:
                p.write_text(json.dumps(data))
                with self.assertRaises(ValueError):load_bindings(p)


if __name__=='__main__':unittest.main()
