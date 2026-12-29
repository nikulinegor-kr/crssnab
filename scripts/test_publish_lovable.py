import unittest
from publish_lovable import publish

SHA = 'a' * 40


class PublishTests(unittest.TestCase):
    def test_missing_key_never_calls_api(self):
        with self.assertRaisesRegex(RuntimeError, 'LOVABLE_API_KEY'):
            publish('', SHA, lambda *args: self.fail('Unexpected API call'))

    def test_wrong_commit_never_publishes(self):
        def api(method, path, key, payload=None):
            self.assertEqual(method, 'GET')
            return {'latest_commit_sha': 'b' * 40}
        with self.assertRaisesRegex(RuntimeError, 'not started'):
            publish('test', SHA, api, lambda _: None)

    def test_publish_once_and_poll(self):
        calls = []
        def api(method, path, key, payload=None):
            calls.append((method, path))
            if path == '':
                return {'latest_commit_sha': SHA}
            return {'id': 'deploy-1', 'status': 'running' if method == 'POST' else 'completed'}
        publish('test', SHA, api, lambda _: None)
        self.assertEqual(calls, [('GET', ''), ('POST', '/publish'), ('GET', '/publish/deploy-1')])


if __name__ == '__main__':
    unittest.main()
